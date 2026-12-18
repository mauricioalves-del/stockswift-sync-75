// IA de Controle — apresentação (.pptx) no padrão visual do MBR: capa, resumo executivo, radar de atenção,
// planos de ação (com status das tarefas) e próximos passos. Montada no navegador, com a sessão do administrador.
import PptxGenJS from "pptxgenjs";
import { supabase } from "@/integrations/supabase/client";
import { ALTURA, COR, LARGURA, MARGEM } from "./mbr/formato";
import { cabecalho, fundo, retangulo, texto } from "./mbr/kit";

type Ponto = { pilar: string; titulo: string; descricao: string; severidade: number; origem: string; status: string; prioridade: number };
type Acao = { titulo: string; area: string | null; prioridade: string; prazo: string | null; status: string; tarefa_id: string | null; indicador: string | null; diagnostico: string | null; plano_id: string };

const SEV_COR: Record<number, string> = { 3: COR.ERRO, 2: COR.ATENCAO, 1: COR.INFO };
const SEV_ROT: Record<number, string> = { 3: "CRÍTICO", 2: "ATENÇÃO", 1: "ACOMPANHAR" };
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const corta = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export async function gerarApresentacaoIa(): Promise<void> {
  const sb = supabase as any;
  const { data: exec } = await sb.from("ia_controle_execucoes").select("data, resumo, created_at").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!exec) throw new Error("Rode o radar antes de gerar a apresentação.");
  const [{ data: pts }, { data: acoes }] = await Promise.all([
    sb.from("ia_controle_radar").select("pilar, titulo, descricao, severidade, origem, status, prioridade").eq("data", exec.data).order("prioridade", { ascending: false }),
    sb.from("ia_controle_propostas").select("titulo, area, prioridade, prazo, status, tarefa_id, indicador, diagnostico, plano_id").neq("status", "rejeitada").order("created_at", { ascending: false }).limit(60),
  ]);
  const pontos = (pts ?? []) as Ponto[];
  const lista = (acoes ?? []) as Acao[];
  const tarefaIds = lista.map((a) => a.tarefa_id).filter(Boolean);
  const { data: ts } = tarefaIds.length ? await sb.from("tarefas_operacionais").select("id, status, data_prevista, responsavel_label, concluido_em").in("id", tarefaIds) : { data: [] };
  const tarefas = new Map((ts ?? []).map((t: any) => [t.id, t]));
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const rotulo = `IA de Controle · ${dataBR(exec.data)}`;

  const p = new PptxGenJS();
  p.defineLayout({ name: "IA", width: LARGURA, height: ALTURA }); p.layout = "IA";
  let pag = 1;

  // Capa
  const capa = p.addSlide(); fundo(capa, COR.AZUL_INSTITUCIONAL);
  texto(capa, 1, 2.2, 11.3, 0.3, "M Á G I O   ·   C H O C O L A T E S", { tamanho: 13, negrito: true, cor: COR.AZUL_CLARO });
  texto(capa, 1, 2.7, 11.3, 1.0, "Radar de Controle e Planos de Ação", { tamanho: 38, negrito: true, cor: COR.BRANCO });
  texto(capa, 1, 3.8, 11.3, 0.4, `Análise da IA de Controle · posição de ${dataBR(exec.data)}`, { tamanho: 16, cor: COR.OFF_WHITE });
  texto(capa, 1, 6.6, 11.3, 0.3, `Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} a partir dos dados do Stock Savvy`, { tamanho: 10, cor: COR.AZUL_CLARO });

  // Resumo executivo + números
  const s1 = p.addSlide(); fundo(s1, COR.BRANCO);
  const criticos = pontos.filter((x) => x.severidade === 3).length;
  cabecalho(s1, criticos ? `${criticos} ponto(s) crítico(s) exigem ação imediata` : "Nenhum ponto crítico na varredura", rotulo, ++pag, "Resumo executivo");
  const cards: [string, string, string][] = [
    ["Pontos de atenção", String(pontos.length), COR.AZUL_INSTITUCIONAL],
    ["Críticos", String(criticos), criticos ? COR.ERRO : COR.SUCESSO],
    ["Ações em execução", String(lista.filter((a) => a.status === "aprovada").length), COR.VERDE_AMAZONIA],
    ["Aguardando decisão", String(lista.filter((a) => a.status === "proposta").length), COR.ATENCAO],
  ];
  cards.forEach(([r, v, c], i) => {
    const x = MARGEM + i * 3.1;
    retangulo(s1, x, 1.45, 2.9, 1.1, { fill: COR.CINZA_LINHA_PAR, borda: COR.CINZA_CLARO });
    retangulo(s1, x, 1.45, 0.08, 1.1, { fill: c, arredondado: false });
    texto(s1, x + 0.25, 1.55, 2.5, 0.3, r.toUpperCase(), { tamanho: 10, negrito: true, cor: COR.CINZA_TEXTO });
    texto(s1, x + 0.25, 1.85, 2.5, 0.6, v, { tamanho: 30, negrito: true, cor: c });
  });
  texto(s1, MARGEM, 2.85, LARGURA - 2 * MARGEM, 4.2, (exec.resumo ?? "Resumo executivo indisponível.").replace(/\*\*/g, "").split("\n").filter((l: string) => l.trim()), { tamanho: 14, espacamento: 1.15 });

  // Radar: até 8 pontos por slide
  for (let i = 0; i < pontos.length; i += 4) {
    const s = p.addSlide(); fundo(s, COR.BRANCO);
    cabecalho(s, "Radar de atenção: onde agir primeiro", rotulo, ++pag, `Pontos ${i + 1}–${Math.min(i + 4, pontos.length)} de ${pontos.length}, ordenados por prioridade (severidade × peso aprendido)`);
    pontos.slice(i, i + 4).forEach((pt, j) => {
      const y = 1.45 + j * 1.45;
      retangulo(s, MARGEM, y, LARGURA - 2 * MARGEM, 1.3, { fill: COR.BRANCO, borda: COR.CINZA_CLARO });
      retangulo(s, MARGEM, y, 0.1, 1.3, { fill: SEV_COR[pt.severidade] ?? COR.SEM_DADO, arredondado: false });
      texto(s, MARGEM + 0.3, y + 0.12, 3.2, 0.25, `${SEV_ROT[pt.severidade] ?? ""} · ${pt.pilar.toUpperCase()}`, { tamanho: 9, negrito: true, cor: SEV_COR[pt.severidade] ?? COR.SEM_DADO });
      texto(s, MARGEM + 0.3, y + 0.38, 11.8, 0.35, corta(pt.titulo, 120), { tamanho: 15, negrito: true, cor: COR.AZUL_INSTITUCIONAL });
      texto(s, MARGEM + 0.3, y + 0.75, 11.8, 0.5, corta(pt.descricao, 260), { tamanho: 11 });
    });
  }

  // Planos de ação: tabela
  if (lista.length) {
    for (let i = 0; i < lista.length; i += 10) {
      const s = p.addSlide(); fundo(s, COR.BRANCO);
      cabecalho(s, "Planos de ação e acompanhamento", rotulo, ++pag, "Propostos pela IA; viram tarefa em Planejamento após aprovação de um administrador");
      const cab = ["Ação", "Área", "Prioridade", "Prazo", "Situação"].map((t) => ({ text: t, options: { bold: true, color: COR.BRANCO, fill: { color: COR.AZUL_INSTITUCIONAL } } }));
      const linhas = lista.slice(i, i + 10).map((a, k) => {
        const t = a.tarefa_id ? (tarefas.get(a.tarefa_id) as any) : null;
        const atrasada = t && !t.concluido_em && t.data_prevista && t.data_prevista < hoje;
        const sit = a.status === "proposta" ? "Aguardando decisão" : t ? (t.concluido_em ? "Concluída" : atrasada ? "ATRASADA" : t.status) : "Aprovada";
        const fill = { color: k % 2 ? COR.BRANCO : COR.CINZA_LINHA_PAR };
        return [
          { text: corta(a.titulo, 90), options: { fill } }, { text: a.area ?? "—", options: { fill } },
          { text: a.prioridade === "Media" ? "Média" : a.prioridade, options: { fill, color: a.prioridade === "Alta" ? COR.ERRO : COR.CINZA_TEXTO, bold: a.prioridade === "Alta" } },
          { text: (t?.data_prevista ?? a.prazo) ? dataBR(t?.data_prevista ?? a.prazo) : "—", options: { fill } },
          { text: sit, options: { fill, color: sit === "ATRASADA" ? COR.ERRO : sit === "Concluída" ? COR.SUCESSO : COR.CINZA_TEXTO, bold: sit === "ATRASADA" } },
        ];
      });
      s.addTable([cab, ...linhas] as any, { x: MARGEM, y: 1.45, w: LARGURA - 2 * MARGEM, colW: [6.3, 1.9, 1.2, 1.2, 1.733], fontFace: "Arial", fontSize: 11, color: COR.CINZA_TEXTO, border: { type: "solid", color: COR.CINZA_CLARO, pt: 0.5 }, rowH: 0.42, valign: "middle" });
    }
  }

  // Próximos passos
  const fim = p.addSlide(); fundo(fim, COR.BRANCO);
  cabecalho(fim, "Próximos passos", rotulo, ++pag);
  const passos = [
    ...pontos.filter((x) => x.severidade === 3 && x.status === "novo").slice(0, 3).map((x) => `Gerar e aprovar plano de ação para: ${corta(x.titulo, 100)}`),
    lista.some((a) => a.status === "proposta") ? "Decidir as ações aguardando aprovação na IA de Controle → Planos de ação" : "",
    "Acompanhar diariamente o Radar de Atenção (atualizado às 7h) e avaliar os alertas com 👍/👎 para calibrar a IA",
  ].filter(Boolean);
  texto(fim, MARGEM, 1.5, LARGURA - 2 * MARGEM, 5, passos.map((x, i) => `${i + 1}.  ${x}`), { tamanho: 16, espacamento: 1.4 });

  await p.writeFile({ fileName: `IA_de_Controle_${exec.data}.pptx` });
}
