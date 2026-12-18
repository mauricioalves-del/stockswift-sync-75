// Edge Function: Trend diária de Shelf dos Panettones no Slack.
// Disparada por pg_cron todos os dias às 9h de Brasília (uma Trend nova por dia). Lê os SKUs premium ativos cuja descrição
// tem "panettone"/"panetone" (premium_prioridades), o estoque por almoxarifado e validade
// (estoque_sistemico) e publica no canal configurado:
//   1) a Trend do dia (mensagem principal) — nova todos os dias (modo "diaria", padrão);
//      com trend_panettone_modo = "continua", reaproveita a Trend aberta;
//   2) como resposta na conversa: link do sistema filtrado nos panettones, responsáveis em cópia
//      e a tabela de Shelf de cada panettone.
// Cada envio fica registrado em trend_panettone_envios (com o link da Trend), e a tela
// Shelf Life → Premium mostra o link para acompanhar.
//
// Protegida por segredo compartilhado (header x-cron-secret). Corpo opcional:
//   {"dry_run": true}     devolve as mensagens sem publicar;
//   {"forcar": true}      publica de novo mesmo que hoje já tenha saído;
//   {"nova_trend": true}  fecha a Trend aberta e abre outra.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  ehDoFiltro, linkSistema, montarPainel, normalizar, respostasDoDia, resumir, textoTrend, tipoResponsavel, TITULO_PADRAO,
  type Limites, type LinhaEstoque, type Prioridade,
} from "./montagem.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const GATEWAY = "https://connector-gateway.lovable.dev/slack/api";
const APP_URL_PADRAO = "https://stockswift-sync-75.lovable.app/shelf-life/premium";
const CANAL_PADRAO = "#comercial-pdv";
const TERMOS_PADRAO = ["panettone", "panetone"];
const RESPONSAVEIS_PADRAO = ["Alex Adjiman", "Pedro Parente", "Lívia Figueiredo", "Maíra Terena", "Leandro Silva"];

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

async function cfgBruto(admin: any, chave: string): Promise<unknown> {
  const { data } = await admin.from("app_config").select("valor").eq("chave", chave).maybeSingle();
  return data?.valor ?? null;
}
async function cfgTexto(admin: any, chave: string): Promise<string | null> {
  const v = await cfgBruto(admin, chave);
  if (v == null) return null;
  const s = (typeof v === "string" ? v : String(v)).trim();
  return s || null;
}
async function cfgLista(admin: any, chave: string, padrao: string[]): Promise<string[]> {
  const v = await cfgBruto(admin, chave);
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof v === "string" && v.trim()) return v.split(/[;,\n]/).map((s) => s.trim()).filter(Boolean);
  return padrao;
}
function lerLimite(v: string | null, padrao: number): number {
  const n = v == null ? NaN : Number(String(v).replace(",", "."));
  return (Number.isFinite(n) && n > 0 && n <= 200 ? n : padrao) / 100;
}
function hojeSaoPaulo(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

async function slack(method: string, body: Record<string, unknown>) {
  const res = await fetch(`${GATEWAY}/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("LOVABLE_API_KEY")}`,
      "X-Connection-Api-Key": Deno.env.get("SLACK_API_KEY") ?? "",
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Slack ${method.split("?")[0]} [${res.status}]: ${txt.slice(0, 200)}`);
  const j = JSON.parse(txt);
  if (!j.ok) throw new Error(`Slack ${method.split("?")[0]}: ${j.error}`);
  return j;
}

/** Converte a lista de responsáveis (ID do Slack, e-mail ou nome) em menções <@U…>. */
async function resolverMencoes(lista: string[]): Promise<{ mencoes: string[]; naoEncontrados: string[] }> {
  const mencoes: string[] = [];
  const naoEncontrados: string[] = [];
  const nomes: string[] = [];
  for (const item of lista) {
    const t = tipoResponsavel(item);
    if (t === "id") mencoes.push(`<@${item.trim()}>`);
    else if (t === "email") {
      try { const u = await slack(`users.lookupByEmail?email=${encodeURIComponent(item.trim())}`, {}); mencoes.push(`<@${u.user.id}>`); }
      catch { naoEncontrados.push(item); }
    } else nomes.push(item);
  }
  if (nomes.length) {
    // Procura por nome no diretório do Slack (nome completo ou nome de exibição, sem acentos).
    const pendentes = new Map(nomes.map((n) => [normalizar(n), n]));
    let cursor = "";
    for (let pagina = 0; pagina < 20 && pendentes.size; pagina++) {
      const r = await slack(`users.list?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, {});
      for (const u of (r.members ?? []) as any[]) {
        if (u.deleted || u.is_bot) continue;
        const candidatos = [u.real_name, u.profile?.real_name, u.profile?.display_name, u.name].filter(Boolean).map((x: string) => normalizar(x));
        for (const [chave, original] of [...pendentes]) {
          if (candidatos.includes(chave)) { mencoes.push(`<@${u.id}>`); pendentes.delete(chave); void original; }
        }
      }
      cursor = r.response_metadata?.next_cursor ?? "";
      if (!cursor) break;
    }
    naoEncontrados.push(...pendentes.values());
  }
  // Quem não foi encontrado aparece em negrito, para ninguém ficar de fora da cópia.
  return { mencoes: [...mencoes, ...naoEncontrados.map((n) => `*${n}*`)], naoEncontrados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const segredo = await cfgTexto(admin, "trend_panettone_cron_secret");
    if (!segredo || req.headers.get("x-cron-secret") !== segredo) {
      return json({ ok: false, code: "FORBIDDEN", error: "Segredo de agendamento inválido ou ausente" }, 403);
    }

    let corpo: Record<string, unknown> = {};
    try { corpo = await req.json(); } catch { /* corpo vazio */ }
    const dryRun = corpo.dry_run === true;
    const forcar = corpo.forcar === true;
    const novaTrend = corpo.nova_trend === true;

    const hoje = hojeSaoPaulo();
    const canal = (await cfgTexto(admin, "trend_panettone_canal")) ?? CANAL_PADRAO;
    const modo = (await cfgTexto(admin, "trend_panettone_modo")) === "continua" ? "continua" : "diaria";
    const titulo = (await cfgTexto(admin, "trend_panettone_titulo")) ?? TITULO_PADRAO;
    const appUrl = (await cfgTexto(admin, "trend_panettone_link")) ?? APP_URL_PADRAO;
    const termos = await cfgLista(admin, "trend_panettone_termos", TERMOS_PADRAO);
    const responsaveis = await cfgLista(admin, "trend_panettone_responsaveis", RESPONSAVEIS_PADRAO);
    const lim: Limites = {
      amarelo: lerLimite(await cfgTexto(admin, "farol_premium_limite_amarelo"), 50),
      vermelho: lerLimite(await cfgTexto(admin, "farol_premium_limite_vermelho"), 75),
    };

    // Já saiu hoje? (evita duplicar se o agendamento rodar duas vezes)
    if (!dryRun && !forcar) {
      const { data: ja } = await admin.from("trend_panettone_envios")
        .select("id").eq("data", hoje).not("resposta_ts", "is", null).is("erro", null).limit(1);
      if (ja && ja.length) return json({ ok: true, pulado: true, motivo: "Atualização de hoje já publicada." });
    }

    // Dados
    const { data: prios, error: perr } = await admin
      .from("premium_prioridades").select("id_produto, descricao, faixa, doi_dias").eq("ativo", true);
    if (perr) throw perr;
    const panettones = ((prios ?? []) as Prioridade[]).filter((p) => ehDoFiltro(p.descricao, termos));
    if (!panettones.length) {
      return json({ ok: false, code: "NO_ITEMS", error: `Nenhum SKU ativo em premium_prioridades com: ${termos.join(", ")}.` });
    }
    const { data: estoque, error: eerr } = await admin
      .from("estoque_sistemico")
      .select("id_produto, origem, quantidade, custo_unitario, data_validade")
      .in("id_produto", panettones.map((p) => p.id_produto))
      .gt("quantidade", 0)
      .limit(5000);
    if (eerr) throw eerr;

    const skus = montarPainel(panettones, (estoque ?? []) as LinhaEstoque[], hoje, lim);
    const resumo = resumir(skus);
    const link = linkSistema(appUrl, panettones.map((p) => p.id_produto));

    if (dryRun) {
      const msgs = respostasDoDia(skus, hoje, link, responsaveis.map((r) => `@${r}`), lim);
      return json({ ok: true, dry_run: true, data: hoje, canal, modo, trend: textoTrend(titulo, null, hoje, modo), respostas: msgs, resumo });
    }

    if (!Deno.env.get("LOVABLE_API_KEY") || !Deno.env.get("SLACK_API_KEY")) {
      return json({ ok: false, code: "SLACK_NOT_CONNECTED", error: "Conector do Slack não está ligado ao projeto." });
    }

    // Trend aberta (modo contínuo) ou nova
    let trend: { id: string; numero: number; canal: string; thread_ts: string; link: string | null } | null = null;
    if (modo === "continua" && !novaTrend) {
      const { data: t } = await admin.from("trend_panettone")
        .select("id, numero, canal, thread_ts, link").eq("aberta", true).not("thread_ts", "is", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (t) trend = t as any;
    } else if (modo === "diaria" && !novaTrend) {
      // Publicação manual no mesmo dia: responde na Trend de hoje em vez de abrir outra.
      const { data: e } = await admin.from("trend_panettone_envios")
        .select("trend_id").eq("data", hoje).not("trend_id", "is", null).not("resposta_ts", "is", null).is("erro", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (e?.trend_id) {
        const { data: t } = await admin.from("trend_panettone")
          .select("id, numero, canal, thread_ts, link").eq("id", e.trend_id).not("thread_ts", "is", null).maybeSingle();
        if (t) trend = t as any;
      }
    }

    const { data: envio } = await admin.from("trend_panettone_envios")
      .insert({ data: hoje, trend_id: trend?.id ?? null, resumo }).select("id").single();

    try {
      if (!trend) {
        await admin.from("trend_panettone").update({ aberta: false }).eq("aberta", true);
        const { data: nova, error: nerr } = await admin.from("trend_panettone")
          .insert({ canal, aberta: true }).select("id, numero").single();
        if (nerr) throw nerr;
        const raiz = await slack("chat.postMessage", { channel: canal, text: textoTrend(titulo, nova.numero, hoje, modo), unfurl_links: false });
        let permalink: string | null = null;
        try {
          const p = await slack(`chat.getPermalink?channel=${encodeURIComponent(raiz.channel)}&message_ts=${encodeURIComponent(raiz.ts)}`, {});
          permalink = p.permalink ?? null;
        } catch { /* opcional */ }
        await admin.from("trend_panettone").update({ canal: raiz.channel, thread_ts: raiz.ts, link: permalink }).eq("id", nova.id);
        trend = { id: nova.id, numero: nova.numero, canal: raiz.channel, thread_ts: raiz.ts, link: permalink };
      }

      const { mencoes, naoEncontrados } = await resolverMencoes(responsaveis);
      const msgs = respostasDoDia(skus, hoje, link, mencoes, lim);
      let primeiraTs: string | null = null;
      for (const texto of msgs) {
        const r = await slack("chat.postMessage", { channel: trend.canal, thread_ts: trend.thread_ts, text: texto, unfurl_links: false });
        primeiraTs ??= r.ts;
      }

      await admin.from("trend_panettone_envios").update({
        trend_id: trend.id, resposta_ts: primeiraTs, resumo: { ...resumo, mencoes_nao_encontradas: naoEncontrados },
      }).eq("id", envio?.id);
      await admin.from("audit_logs").insert({
        usuario: null, acao: "TREND_PANETTONE_ENVIADA", entidade: "trend_panettone",
        payload: { data: hoje, trend: trend.numero, link: trend.link, ...resumo, mencoes_nao_encontradas: naoEncontrados },
      });
      return json({ ok: true, data: hoje, trend: trend.numero, link: trend.link, mensagens: msgs.length, ...resumo, mencoes_nao_encontradas: naoEncontrados });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (envio?.id) await admin.from("trend_panettone_envios").update({ erro: msg }).eq("id", envio.id);
      await admin.from("audit_logs").insert({
        usuario: null, acao: "TREND_PANETTONE_FALHA", entidade: "trend_panettone", payload: { data: hoje, erro: msg.slice(0, 400) },
      });
      const amigavel = msg.includes("not_in_channel") ? "O app do Slack não está no canal configurado. Adicione-o ao canal."
        : msg.includes("channel_not_found") ? "Canal do Slack não encontrado. Use o ID do canal em trend_panettone_canal." : msg;
      return json({ ok: false, code: "SLACK_ERROR", error: amigavel });
    }
  } catch (err: any) {
    console.error("trend-panettone-diario", err);
    return json({ ok: false, code: "UNEXPECTED_ERROR", error: err?.message ?? String(err) }, 500);
  }
});
