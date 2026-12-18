// IA de Controle — funções de servidor (somente administradores).
// O chat usa a sessão do próprio administrador (RLS) para ler dados por ferramentas fixas; nenhuma ferramenta escreve.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, isStepCount, tool, APICallError, Output, jsonSchema, NoObjectGeneratedError } from "ai";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLovableAiGatewayRunIdFetch } from "./ai/run-id.server";
import { MODELO_IA } from "./cotacao-ia.server";
import { erroIA } from "./cotacao-ia";
import { INSTRUCAO_VOZ } from "./ia-controle-voz";
import { OPS, TABELAS_IA, agregar, aplicarFiltros, instrucoesIA, serieComTendencia, validarColuna, validarTabela, type Filtro, type Medida } from "./ia-controle";

const GATEWAY = "https://ai.gateway.lovable.dev/v1";
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

async function exigirAdmin(sb: any) {
  const { data } = await sb.rpc("get_my_role");
  if (data !== "ADMINISTRADOR") throw new Error("A IA de Controle é exclusiva de administradores.");
}

const filtroSchema = z.object({
  coluna: z.string().describe("nome da coluna"),
  op: z.enum(OPS),
  valor: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()])), z.null()]).optional(),
});
const medidaSchema = z.object({
  op: z.enum(["count", "sum", "avg", "min", "max"]),
  coluna: z.string().optional().describe("coluna numérica (não precisa para count)"),
  multiplicar_por: z.string().optional().describe("outra coluna para multiplicar antes de somar, ex.: custo_unitario"),
});
const tabelaSchema = z.string().describe(`uma destas: ${Object.keys(TABELAS_IA).join(", ")}`);

async function lerTudo(sb: any, tabela: string, colunas: string, filtros: Filtro[], max: number) {
  const out: Record<string, unknown>[] = [];
  for (let de = 0; de < max; de += 1000) {
    const { data, error } = await aplicarFiltros(sb.from(tabela).select(colunas), filtros).range(de, Math.min(de + 999, max - 1));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

function ferramentas(sb: any, registro: { ferramenta: string; entrada: unknown }[]) {
  const reg = <T,>(nome: string, entrada: unknown, f: () => Promise<T>) => { registro.push({ ferramenta: nome, entrada }); return f().catch((e) => ({ erro: e instanceof Error ? e.message : String(e) })); };
  return {
    radar_atual: tool({
      description: "Pontos de atenção do Radar mais recente (calculados pelos detectores), já priorizados, com números e link da tela.",
      inputSchema: z.object({}),
      execute: async (e) => reg("radar_atual", e, async () => {
        const { data: ult } = await sb.from("ia_controle_radar").select("data").order("data", { ascending: false }).limit(1).maybeSingle();
        if (!ult) return { aviso: "Radar ainda não rodou." };
        const { data } = await sb.from("ia_controle_radar").select("pilar, titulo, descricao, severidade, origem, metrica, link, prioridade, status").eq("data", ult.data).order("prioridade", { ascending: false });
        return { data: ult.data, pontos: data ?? [] };
      }),
    }),
    descrever_tabela: tool({
      description: "Mostra as colunas e uma linha de exemplo de uma tabela permitida.",
      inputSchema: z.object({ tabela: tabelaSchema }),
      execute: async (e) => reg("descrever_tabela", e, async () => {
        const t = validarTabela(e.tabela);
        const { data, error } = await sb.from(t).select("*").limit(1);
        if (error) throw new Error(error.message);
        return { tabela: t, sobre: TABELAS_IA[t], colunas: data?.[0] ? Object.keys(data[0]) : [], exemplo: data?.[0] ?? null };
      }),
    }),
    consultar: tool({
      description: "Lista linhas de uma tabela permitida, com colunas, filtros e ordenação (no máximo 100 linhas). Use para ver exemplos e detalhes, não para contas.",
      inputSchema: z.object({
        tabela: tabelaSchema, colunas: z.array(z.string()).max(15),
        filtros: z.array(filtroSchema).max(12).optional(),
        ordenar_por: z.string().optional(), decrescente: z.boolean().optional(), limite: z.number().int().min(1).max(100).optional(),
      }),
      execute: async (e) => reg("consultar", e, async () => {
        const t = validarTabela(e.tabela);
        let q = aplicarFiltros(sb.from(t).select(e.colunas.map(validarColuna).join(",")), e.filtros as Filtro[]);
        if (e.ordenar_por) q = q.order(validarColuna(e.ordenar_por), { ascending: !e.decrescente });
        const { data, error } = await q.limit(e.limite ?? 30);
        if (error) throw new Error(error.message);
        return { linhas: data ?? [], quantidade: data?.length ?? 0 };
      }),
    }),
    agregar: tool({
      description: "Calcula contagem/soma/média/mín/máx agrupando por colunas (lê até 50.000 linhas). Ex.: valor do estoque por almoxarifado = sum(quantidade × custo_unitario) agrupado por origem.",
      inputSchema: z.object({ tabela: tabelaSchema, agrupar_por: z.array(z.string()).max(3), medida: medidaSchema, filtros: z.array(filtroSchema).max(12).optional() }),
      execute: async (e) => reg("agregar", e, async () => {
        const t = validarTabela(e.tabela);
        const cols = [...new Set([...e.agrupar_por, e.medida.coluna, e.medida.multiplicar_por].filter(Boolean) as string[])].map(validarColuna);
        const linhas = await lerTudo(sb, t, cols.length ? cols.join(",") : "*", (e.filtros ?? []) as Filtro[], 50000);
        return agregar(linhas, e.agrupar_por, e.medida as Medida);
      }),
    }),
    tendencia: tool({
      description: "Série diária de uma medida e tendência linear com projeção (aprendizado estatístico sobre o histórico). Use para 'está piorando?', 'para onde vai?'.",
      inputSchema: z.object({ tabela: tabelaSchema, coluna_data: z.string(), medida: medidaSchema, filtros: z.array(filtroSchema).max(12).optional(), projetar_dias: z.number().int().min(1).max(30).optional() }),
      execute: async (e) => reg("tendencia", e, async () => {
        const t = validarTabela(e.tabela);
        const cols = [...new Set([e.coluna_data, e.medida.coluna, e.medida.multiplicar_por].filter(Boolean) as string[])].map(validarColuna);
        const linhas = await lerTudo(sb, t, cols.join(","), (e.filtros ?? []) as Filtro[], 100000);
        return serieComTendencia(linhas, e.coluna_data, e.medida as Medida, e.projetar_dias ?? 7);
      }),
    }),
  };
}

export const perguntarIaControle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ conversaId: z.string().uuid(), pergunta: z.string().trim().min(2).max(2000), voz: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await exigirAdmin(sb);
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Serviço de IA não configurado neste projeto.");

    const [{ data: hist }, { data: lic }, { data: exec }] = await Promise.all([
      sb.from("ia_controle_mensagens").select("papel, conteudo").eq("conversa_id", data.conversaId).order("created_at", { ascending: true }).limit(40),
      sb.from("ia_controle_memoria").select("texto").eq("ativo", true).order("created_at", { ascending: false }).limit(40),
      sb.from("ia_controle_execucoes").select("resumo").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    await sb.from("ia_controle_mensagens").insert({ conversa_id: data.conversaId, papel: "user", conteudo: data.pergunta });

    const registro: { ferramenta: string; entrada: unknown }[] = [];
    const runIdFetch = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({ baseURL: GATEWAY, apiKey, headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" }, fetch: runIdFetch.fetch });
    try {
      const r = await generateText({
        model: provider.responses(MODELO_IA),
        instructions: instrucoesIA(hojeSP(), (lic ?? []).map((l: { texto: string }) => l.texto), exec?.resumo ?? null) + (data.voz ? INSTRUCAO_VOZ : ""),
        messages: [
          ...((hist ?? []).slice(-12) as { papel: "user" | "assistant"; conteudo: string }[]).map((m) => ({ role: m.papel, content: m.conteudo })),
          { role: "user" as const, content: data.pergunta },
        ],
        tools: ferramentas(sb, registro),
        stopWhen: isStepCount(10),
        providerOptions: { openai: { reasoningEffort: "low", store: false } },
      });
      const resposta = r.text.trim() || "Não consegui concluir a análise. Tente reformular a pergunta.";
      const { data: msg } = await sb.from("ia_controle_mensagens")
        .insert({ conversa_id: data.conversaId, papel: "assistant", conteudo: resposta, consultas: registro }).select("id").single();
      return { id: msg?.id as string | undefined, resposta, consultas: registro.length };
    } catch (e) {
      if (APICallError.isInstance(e)) throw new Error(erroIA(e.statusCode, undefined));
      throw e instanceof Error ? e : new Error(String(e));
    }
  });

/** 👍/👎 em ponto do radar ou resposta. Um 👎 com comentário vira lição permanente na memória da IA. */
export const registrarFeedbackIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    alvo_tipo: z.enum(["radar", "resposta"]), alvo_id: z.string().uuid(), chave: z.string().max(80).default(""),
    nota: z.union([z.literal(1), z.literal(-1)]), comentario: z.string().trim().max(600).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await exigirAdmin(sb);
    const { error } = await sb.from("ia_controle_feedback").insert({ ...data, comentario: data.comentario || null });
    if (error) throw new Error(error.message);
    let licao = false;
    if (data.comentario && data.comentario.length >= 3) {
      const texto = data.alvo_tipo === "radar" ? `Sobre o alerta "${data.chave}": ${data.comentario}` : data.comentario;
      const { error: e2 } = await sb.from("ia_controle_memoria").insert({ texto: texto.slice(0, 600), origem: "correcao" });
      licao = !e2;
    }
    return { ok: true, licao };
  });

/** Roda o radar agora (mesma rotina das 7h). */
export const rodarRadarAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await exigirAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cfg } = await (supabaseAdmin as any).from("app_config").select("valor").eq("chave", "ia_controle_cron_secret").maybeSingle();
    const secret = cfg?.valor ? String(cfg.valor).replace(/^"|"$/g, "") : "";
    if (!secret) return { ok: false, error: "Agendamento do radar não configurado (migration pendente)." };
    const r = await fetch(`${process.env["SUPABASE_URL"]}/functions/v1/ia-controle-radar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": secret, apikey: process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "" },
      body: "{}",
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body?.ok === false) return { ok: false, error: body?.error ?? `Falha no radar (HTTP ${r.status})` };
    return { ok: true, pontos: body.pontos as number, criticos: body.criticos as number, falhas: (body.falhas ?? []) as string[] };
  });


// ---------------- Etapa 2: planos de ação (IA propõe, administrador aprova) ----------------
const ESQUEMA_PLANO = {
  type: "object", additionalProperties: false, required: ["diagnostico", "acoes"],
  properties: {
    diagnostico: { type: "string", description: "2 a 4 frases: causa provável e impacto, só com números consultados" },
    acoes: {
      type: "array", minItems: 2, maxItems: 6,
      items: {
        type: "object", additionalProperties: false, required: ["titulo", "descricao", "area", "prioridade", "prazo_dias", "indicador"],
        properties: {
          titulo: { type: "string", description: "verbo no infinitivo, até 90 caracteres" },
          descricao: { type: "string", description: "o que fazer, como e onde no sistema, até 500 caracteres" },
          area: { type: "string", description: "área responsável (ex.: Controle, Qualidade, PCP, Comercial, Logística, Suprimentos)" },
          prioridade: { type: "string", enum: ["Alta", "Media", "Baixa"] },
          prazo_dias: { type: "integer", minimum: 1, maximum: 60 },
          indicador: { type: "string", description: "como saber que resolveu (meta mensurável)" },
        },
      },
    },
  },
} as const;
type PlanoIA = { diagnostico: string; acoes: { titulo: string; descricao: string; area: string; prioridade: "Alta" | "Media" | "Baixa"; prazo_dias: number; indicador: string }[] };

export const gerarPlanoAcao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ radarId: z.string().uuid().optional(), tema: z.string().trim().max(600).optional() })
    .refine((x) => x.radarId || (x.tema && x.tema.length >= 5), "Informe um ponto do radar ou um tema.").parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await exigirAdmin(sb);
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Serviço de IA não configurado neste projeto.");

    let ponto: any = null;
    if (data.radarId) {
      const { data: p } = await sb.from("ia_controle_radar").select("id, chave, pilar, titulo, descricao, metrica, link").eq("id", data.radarId).maybeSingle();
      if (!p) throw new Error("Ponto do radar não encontrado.");
      ponto = p;
    }
    const [{ data: lic }, { data: hist }] = await Promise.all([
      sb.from("ia_controle_memoria").select("texto").eq("ativo", true).order("created_at", { ascending: false }).limit(40),
      // Aprendizado: o que já foi aprovado/rejeitado para este mesmo tipo de problema.
      sb.from("ia_controle_propostas").select("titulo, status, motivo_rejeicao").eq("chave", ponto?.chave ?? "tema").neq("status", "proposta").order("created_at", { ascending: false }).limit(20),
    ]);
    const aprendido = (hist ?? []).map((h: any) => `- ${h.status === "aprovada" ? "APROVADA" : `REJEITADA${h.motivo_rejeicao ? ` (motivo: ${h.motivo_rejeicao})` : ""}`}: ${h.titulo}`).join("\n");
    const pedido = `Monte um plano de ação para ${ponto ? `este ponto do Radar de Atenção:\n${JSON.stringify({ pilar: ponto.pilar, titulo: ponto.titulo, descricao: ponto.descricao, metrica: ponto.metrica, tela: ponto.link })}` : `este tema: ${data.tema}`}

Investigue com as ferramentas o necessário para entender a causa (ex.: quais almoxarifados, produtos, responsáveis, há quanto tempo). Depois proponha de 2 a 6 ações práticas, cada uma com área responsável, prioridade, prazo em dias e indicador mensurável. Prefira ações que ataquem a causa, não só o sintoma.
${aprendido ? `\nDecisões anteriores dos administradores para este tipo de problema (repita o padrão das aprovadas, evite o das rejeitadas):\n${aprendido}` : ""}`;

    const registro: { ferramenta: string; entrada: unknown }[] = [];
    const runIdFetch = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({ baseURL: GATEWAY, apiKey, headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" }, fetch: runIdFetch.fetch });
    let plano: PlanoIA;
    try {
      const r = await generateText({
        model: provider.responses(MODELO_IA),
        instructions: instrucoesIA(hojeSP(), (lic ?? []).map((l: { texto: string }) => l.texto), null),
        messages: [{ role: "user", content: pedido }],
        tools: ferramentas(sb, registro),
        stopWhen: isStepCount(8),
        output: Output.object({ schema: jsonSchema(ESQUEMA_PLANO as any) }),
        providerOptions: { openai: { reasoningEffort: "low", store: false } },
      });
      plano = r.output as PlanoIA;
    } catch (e) {
      if (APICallError.isInstance(e)) throw new Error(erroIA(e.statusCode, undefined));
      if (NoObjectGeneratedError.isInstance(e)) throw new Error("A IA respondeu fora do formato esperado. Tente gerar novamente.");
      throw e instanceof Error ? e : new Error(String(e));
    }
    const planoId = crypto.randomUUID();
    const hoje = hojeSP();
    const prazo = (dias: number) => new Date(Date.parse(hoje + "T12:00:00Z") + Math.max(1, Math.min(60, dias | 0)) * 86400000).toISOString().slice(0, 10);
    const linhas = plano.acoes.slice(0, 6).map((a) => ({
      plano_id: planoId, radar_id: ponto?.id ?? null, chave: ponto?.chave ?? "tema", diagnostico: plano.diagnostico.slice(0, 1500),
      titulo: a.titulo.slice(0, 200), descricao: a.descricao.slice(0, 1500), area: a.area.slice(0, 80),
      prioridade: (["Alta", "Media", "Baixa"] as const).includes(a.prioridade) ? a.prioridade : "Media",
      prazo: prazo(a.prazo_dias), indicador: a.indicador.slice(0, 500), link: ponto?.link ?? null,
    }));
    const { error } = await sb.from("ia_controle_propostas").insert(linhas);
    if (error) throw new Error(error.message);
    if (ponto) await sb.from("ia_controle_radar").update({ status: "em_analise", status_em: new Date().toISOString() }).eq("id", ponto.id).eq("status", "novo");
    return { planoId, acoes: linhas.length, consultas: registro.length };
  });

/** Aprova (cria a tarefa em Planejamento) ou rejeita uma ação proposta. A decisão alimenta o aprendizado. */
export const decidirProposta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    id: z.string().uuid(), aprovar: z.boolean(),
    responsavel_id: z.string().uuid().optional(), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    motivo: z.string().trim().max(500).optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    await exigirAdmin(sb);
    const { data: p } = await sb.from("ia_controle_propostas").select("*").eq("id", data.id).maybeSingle();
    if (!p) throw new Error("Proposta não encontrada.");
    if (p.status !== "proposta") throw new Error("Esta proposta já foi decidida.");

    if (!data.aprovar) {
      const { error } = await sb.from("ia_controle_propostas").update({ status: "rejeitada", motivo_rejeicao: data.motivo || null }).eq("id", p.id);
      if (error) throw new Error(error.message);
      await sb.from("ia_controle_feedback").insert({ alvo_tipo: "proposta", alvo_id: p.id, chave: p.chave, nota: -1, comentario: data.motivo || null });
      if (data.motivo && data.motivo.length >= 3) await sb.from("ia_controle_memoria").insert({ texto: `Plano de ação rejeitado ("${p.titulo}"): ${data.motivo}`.slice(0, 600), origem: "correcao" });
      return { ok: true, tarefaId: null };
    }

    let respLabel: string | null = null;
    if (data.responsavel_id) {
      const { data: prof } = await sb.from("profiles").select("nome").eq("id", data.responsavel_id).maybeSingle();
      respLabel = prof?.nome ?? null;
    }
    const descricao = [p.descricao, p.indicador ? `\nIndicador de sucesso: ${p.indicador}` : "", p.area ? `Área: ${p.area}` : "", "Origem: plano de ação da IA de Controle (aprovado por administrador)."].filter(Boolean).join("\n");
    const { data: t, error: et } = await sb.from("tarefas_operacionais").insert({
      titulo: p.titulo, descricao, prioridade: p.prioridade, data_prevista: data.prazo ?? p.prazo, recorrencia: "Unica",
      responsavel_tipo: "Pessoa", responsavel_id: data.responsavel_id ?? null, responsavel_label: respLabel ?? p.area ?? null,
      link_rota: p.link ?? "/ia-controle", status: "Pendente", criado_por: context.userId,
    }).select("id").single();
    if (et) throw new Error(`Não foi possível criar a tarefa: ${et.message}`);
    const { error } = await sb.from("ia_controle_propostas").update({ status: "aprovada", tarefa_id: t.id, prazo: data.prazo ?? p.prazo }).eq("id", p.id);
    if (error) throw new Error(error.message);
    await sb.from("ia_controle_feedback").insert({ alvo_tipo: "proposta", alvo_id: p.id, chave: p.chave, nota: 1 });
    return { ok: true, tarefaId: t.id as string };
  });
