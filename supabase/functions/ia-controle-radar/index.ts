// Edge Function: Radar de Atenção da IA de Controle.
// Roda todo dia às 7h (pg_cron) e sob demanda (botão da tela /ia-controle, só administradores).
// 1) Carrega os dados dos pilares; 2) roda os detectores determinísticos (regras, anomalias, previsões);
// 3) aplica os pesos aprendidos com o feedback dos administradores; 4) grava os pontos do dia em
// ia_controle_radar (sem perder o status que alguém já deu); 5) pede à IA um resumo executivo curto
// que só pode usar os números dos pontos. Protegida por x-cron-secret.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  detectarAnomaliaBaixas, detectarBaixasParadas, detectarDivergencias, detectarMissoesAtrasadas, detectarNotasPendentes,
  detectarRuptura, detectarShelf, detectarTarefasVencidas, pesosAprendidos, priorizar, addDias, STATUS_BAIXA_PENDENTE, STATUS_TAREFA_ABERTA,
  type Ponto,
} from "./detectores.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODELO = "google/gemini-2.5-flash";
const json = (b: Record<string, unknown>, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Lê todas as páginas (o PostgREST devolve no máximo 1000 linhas por vez). */
async function tudo(q: () => any, max = 50000): Promise<any[]> {
  const out: any[] = [];
  for (let de = 0; de < max; de += 1000) {
    const { data, error } = await q().range(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function rodarDetector(nome: string, f: () => Promise<Ponto[]>, falhas: string[]): Promise<Ponto[]> {
  try { return await f(); } catch (e) { falhas.push(`${nome}: ${e instanceof Error ? e.message : String(e)}`); return []; }
}

async function resumoIA(pontos: (Ponto & { prioridade: number })[], licoes: string[], hoje: string): Promise<string | null> {
  const chave = Deno.env.get("LOVABLE_API_KEY");
  if (!chave || !pontos.length) return pontos.length ? null : "Nenhum ponto de atenção encontrado hoje pelos detectores.";
  const prompt = `Você é a especialista em Controle de Estoque da Mágio Chocolates. Escreva o resumo executivo do Radar de Atenção de ${hoje.split("-").reverse().join("/")} para os administradores.
Regras: português do Brasil; no máximo 6 frases curtas; comece pelo que é mais crítico; use SOMENTE os números dos pontos abaixo (nunca invente nem recalcule); termine com a primeira ação recomendada.
${licoes.length ? `Orientações aprendidas com os administradores (siga sempre):\n${licoes.map((l) => `- ${l}`).join("\n")}\n` : ""}
Pontos (já ordenados por prioridade):
${JSON.stringify(pontos.map((p) => ({ pilar: p.pilar, titulo: p.titulo, descricao: p.descricao, severidade: p.severidade, tipo: p.origem })), null, 1).slice(0, 20000)}`;
  const r = await fetch(GATEWAY, {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODELO, temperature: 0.2, messages: [{ role: "user", content: prompt }] }),
  });
  if (!r.ok) return null;
  const d = await r.json();
  return String(d?.choices?.[0]?.message?.content ?? "").trim() || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: cfg } = await admin.from("app_config").select("valor").eq("chave", "ia_controle_cron_secret").maybeSingle();
    const segredo = typeof cfg?.valor === "string" ? cfg.valor : null;
    if (!segredo || req.headers.get("x-cron-secret") !== segredo) return json({ ok: false, error: "Segredo inválido ou ausente" }, 403);

    const hoje = hojeSP();
    const falhas: string[] = [];
    const pontos: Ponto[] = [];

    pontos.push(...await rodarDetector("shelf", async () => detectarShelf(await tudo(() => admin.from("estoque_sistemico")
      .select("id_produto, descricao, origem, lote, quantidade, custo_unitario, custo_contabil, data_validade").gt("quantidade", 0)), hoje), falhas));
    pontos.push(...await rodarDetector("baixas_paradas", async () => detectarBaixasParadas(await tudo(() => admin.from("solicitacoes_baixa")
      .select("id, status, data_solicitacao, solicitante_nome").in("status", STATUS_BAIXA_PENDENTE)), hoje), falhas));
    pontos.push(...await rodarDetector("baixas_anomalia", async () => detectarAnomaliaBaixas(await tudo(() => admin.from("baixa_operacional")
      .select("data_solicitacao, quantidade, custo_unitario").gte("data_solicitacao", addDias(hoje, -70))), hoje), falhas));
    pontos.push(...await rodarDetector("divergencias", async () => detectarDivergencias(await tudo(() => admin.from("atlas_divergencias")
      .select("id, status, data_deteccao, valor_estimado, divergencia_qtd, almoxarifado").in("status", ["Aberta", "Em_Investigacao"])), hoje), falhas));
    pontos.push(...await rodarDetector("missoes", async () => detectarMissoesAtrasadas(await tudo(() => admin.from("missoes")
      .select("id, titulo, status, data_execucao").eq("status", "PLANEJADA")), hoje), falhas));
    pontos.push(...await rodarDetector("tarefas", async () => detectarTarefasVencidas(await tudo(() => admin.from("tarefas_operacionais")
      .select("id, titulo, status, data_prevista, prioridade, responsavel_label").in("status", STATUS_TAREFA_ABERTA)), hoje), falhas));
    pontos.push(...await rodarDetector("notas", async () => detectarNotasPendentes(await tudo(() => admin.from("notas_pendentes_recebimento")
      .select("id, nr_nf, rsocial, dias_em_aberto, resolvida_em").is("resolvida_em", null))), falhas));
    pontos.push(...await rodarDetector("ruptura", async () => detectarRuptura(await tudo(() => admin.from("abast_disponibilidade_diaria")
      .select("data, elegivel, em_ruptura, venda_perdida_rs, loja").gte("data", addDias(hoje, -20)), 200000), hoje), falhas));

    // Aprendizado: feedback dos administradores sobre pontos do radar (90 dias) ajusta o peso de cada detector.
    const fb = await tudo(() => admin.from("ia_controle_feedback").select("chave, nota").eq("alvo_tipo", "radar").gte("created_at", addDias(hoje, -90)));
    const pesos = pesosAprendidos(fb as { chave: string; nota: number }[]);
    const ordenados = priorizar(pontos, pesos);

    // Grava os pontos do dia preservando o status dado pelos administradores.
    const { data: existentes } = await admin.from("ia_controle_radar").select("chave, status").eq("data", hoje);
    const statusAtual = new Map((existentes ?? []).map((e: any) => [e.chave, e.status]));
    if (ordenados.length) {
      const { error } = await admin.from("ia_controle_radar").upsert(ordenados.map((p) => ({
        data: hoje, chave: p.chave, pilar: p.pilar, titulo: p.titulo, descricao: p.descricao, severidade: p.severidade,
        origem: p.origem, metrica: p.metrica, link: p.link, peso: p.peso, prioridade: p.prioridade,
        status: statusAtual.get(p.chave) ?? "novo",
      })), { onConflict: "data,chave" });
      if (error) throw new Error(error.message);
    }
    // Pontos que sumiram hoje (problema resolvido) saem do radar do dia.
    const chavesHoje = new Set(ordenados.map((p) => p.chave));
    const sumiram = [...statusAtual.keys()].filter((k) => !chavesHoje.has(k));
    if (sumiram.length) await admin.from("ia_controle_radar").delete().eq("data", hoje).in("chave", sumiram).eq("status", "novo");

    const { data: lic } = await admin.from("ia_controle_memoria").select("texto").eq("ativo", true).order("created_at", { ascending: false }).limit(30);
    const resumo = await resumoIA(ordenados, (lic ?? []).map((l: any) => l.texto), hoje);
    await admin.from("ia_controle_execucoes").insert({ data: hoje, pontos: ordenados.length, resumo, falhas: falhas.length ? falhas : null });

    return json({ ok: true, data: hoje, pontos: ordenados.length, criticos: ordenados.filter((p) => p.severidade === 3).length, falhas });
  } catch (e) {
    console.error("ia-controle-radar", e);
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
