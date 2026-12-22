import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blocosAprovacao, blocosDecisao, resumirInventario, textoExecutivo, textosDivergencias, tituloTrendInventario, type ItemInv } from "./inventario-slack";

const GATEWAY = "https://connector-gateway.lovable.dev/slack/api";
const APP_PADRAO = "https://stockswift-sync-75.lovable.app";
const STATUS: Record<string, string> = {
  planejado: "Planejado", lista_gerada: "Lista gerada", em_contagem: "Em contagem", em_recontagem: "Em recontagem", finalizado: "Finalizado", cancelado: "Cancelado",
};

async function slack(method: string, body: Record<string, unknown>) {
  const res = await fetch(`${GATEWAY}/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`,
      "X-Connection-Api-Key": process.env["SLACK_API_KEY"] ?? "",
      "Content-Type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Slack ${method} [${res.status}]: ${txt.slice(0, 200)}`);
  const j = JSON.parse(txt);
  if (!j.ok) throw new Error(`Slack ${method}: ${j.error}`);
  return j;
}
const conectado = () => !!process.env["LOVABLE_API_KEY"] && !!process.env["SLACK_API_KEY"];

/** Menção do Slack pelo e-mail do cadastro; sem conta no Slack, vai o nome em negrito. */
async function mencao(email: string | null, nome: string): Promise<string> {
  if (email) { try { const u = await slack(`users.lookupByEmail?email=${encodeURIComponent(email)}`, {}); return `<@${u.user.id}>`; } catch { /* sem conta */ } }
  return `*${nome}*`;
}
const amigavel = (msg: string) => msg.includes("not_in_channel") ? "O app do Slack não está no canal escolhido: adicione-o ao canal e tente de novo."
  : msg.includes("channel_not_found") ? "Canal do Slack não encontrado. Confira o nome ou o ID do canal." : msg;

// Origem do app para os botões: só aceita o próprio domínio publicado ou a prévia do Lovable.
function origemSegura(o?: string | null): string {
  try { const u = new URL(o ?? ""); if (u.protocol === "https:" && /(^|\.)lovable\.app$|(^|\.)lovableproject\.com$/.test(u.hostname)) return u.origin; } catch { /* inválida */ }
  return APP_PADRAO;
}

const schemaEnviar = z.object({
  inventarioId: z.string().uuid(),
  canal: z.string().trim().min(1).max(120).refine((c) => !/^https?:\/\//i.test(c) && !c.includes("hooks.slack.com"), "Informe o canal do Slack (nome ou ID), não o link de webhook."),
  responsaveis: z.array(z.string().uuid()).max(10),
  observacao: z.string().trim().max(500).optional(),
  origem: z.string().max(200).optional(),
});

export const enviarTrendInventario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schemaEnviar.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!conectado()) throw new Error("Slack não conectado ao projeto.");
    const { data: gestor } = await supabase.rpc("is_gestor", { _user_id: userId });
    if (!gestor) throw new Error("Apenas a gestão pode criar a Trend do inventário.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: inv, error: eInv } = await admin.from("inv_inventarios").select("id, numero, titulo, almoxarifado, status").eq("id", data.inventarioId).maybeSingle();
    if (eInv) throw new Error(eInv.message);
    if (!inv) throw new Error("Inventário não encontrado.");
    if (inv.status === "planejado") throw new Error("O inventário ainda não tem lista gerada.");

    const itens: ItemInv[] = [];
    for (let de = 0; ; de += 1000) {
      const { data: rows, error } = await admin.from("inv_itens")
        .select("codigo_produto, descricao, lote, qtd_sistema, qtd_contagem, qtd_final, custo_unitario")
        .eq("inventario_id", inv.id).order("codigo_produto").range(de, de + 999);
      if (error) throw new Error(error.message);
      itens.push(...(rows ?? []));
      if (!rows || rows.length < 1000) break;
    }
    if (!itens.length) throw new Error("O inventário não tem itens.");
    const resumo = resumirInventario(itens);
    if (!resumo.skusAvaliados) throw new Error("Nenhum SKU com contagem completa ainda: não há resultado para enviar.");

    const ids = Array.from(new Set([userId, ...data.responsaveis]));
    const { data: profs } = await admin.from("profiles").select("id, nome, email").in("id", ids);
    const prof = new Map<string, { nome: string; email: string | null }>((profs ?? []).map((p: any) => [p.id, { nome: p.nome || p.email || "usuário", email: p.email ?? null }]));
    const mencoes: string[] = [];
    for (const r of data.responsaveis) { const p = prof.get(r); if (p) mencoes.push(await mencao(p.email, p.nome)); }
    const eu = prof.get(userId);
    const enviadoPor = eu ? await mencao(eu.email, eu.nome) : "gestão";

    const { divergencias, ...semLista } = resumo;
    const { data: reg, error: eReg } = await admin.from("inv_slack_trends").insert({
      inventario_id: inv.id, canal: data.canal, observacao: data.observacao || null, responsaveis: data.responsaveis, enviado_por: userId,
      resumo: { ...semLista, divergencias: divergencias.slice(0, 500) },
    }).select("id, numero").single();
    if (eReg) throw new Error(eReg.message);

    try {
      const raiz = await slack("chat.postMessage", { channel: data.canal, text: tituloTrendInventario(reg.numero, inv), unfurl_links: false });
      const ts = raiz.ts as string, ch = raiz.channel as string;
      await admin.from("inv_slack_trends").update({ thread_ts: ts, canal: ch }).eq("id", reg.id);
      await slack("chat.postMessage", { channel: ch, thread_ts: ts, text: textoExecutivo(resumo, { status: STATUS[inv.status] ?? inv.status, mencoes, observacao: data.observacao, enviadoPor }) });
      for (const t of textosDivergencias(resumo)) await slack("chat.postMessage", { channel: ch, thread_ts: ts, text: t });
      const url = `${origemSegura(data.origem)}/inventario-trend/${reg.id}`;
      const ap = await slack("chat.postMessage", { channel: ch, thread_ts: ts, ...blocosAprovacao(url, resumo, mencoes) });
      let link: string | null = null;
      try { const p = await slack(`chat.getPermalink?channel=${encodeURIComponent(ch)}&message_ts=${encodeURIComponent(ts)}`, {}); link = p.permalink ?? null; } catch { /* opcional */ }
      await admin.from("inv_slack_trends").update({ aprovacao_ts: ap.ts, link }).eq("id", reg.id);
      // canal usado fica como padrão para a próxima Trend de inventário
      await admin.from("app_config").upsert({ chave: "slack_canal_inventario", valor: data.canal, updated_by: userId, updated_at: new Date().toISOString() });
      return { ok: true, numero: reg.numero as number, link, divergentes: resumo.divergentes };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await admin.from("inv_slack_trends").update({ erro: msg }).eq("id", reg.id);
      throw new Error(amigavel(msg));
    }
  });

/** Canais do Slack visíveis para o app (para escolher o destino da Trend). */
export const listarCanaisSlack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: gestor } = await supabase.rpc("is_gestor", { _user_id: userId });
    if (!gestor) throw new Error("Apenas a gestão pode listar os canais do Slack.");
    if (!conectado()) throw new Error("Slack não conectado ao projeto.");
    const canais: { id: string; nome: string; privado: boolean; membro: boolean }[] = [];
    let cursor = "";
    for (let i = 0; i < 10; i++) {
      const r = await slack(`conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, {});
      for (const c of r.channels ?? []) canais.push({ id: c.id, nome: c.name, privado: !!c.is_private, membro: !!c.is_member });
      cursor = r.response_metadata?.next_cursor ?? "";
      if (!cursor) break;
    }
    canais.sort((a, b) => Number(b.membro) - Number(a.membro) || a.nome.localeCompare(b.nome));
    return { canais };
  });

const schemaDecidir = z.object({
  trendId: z.string().uuid(),
  decisao: z.enum(["APROVADO", "REPROVADO"]),
  comentario: z.string().trim().max(500).optional(),
});

export const decidirTrendInventario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schemaDecidir.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.decisao === "REPROVADO" && !data.comentario) throw new Error("Informe o motivo da reprovação.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: t, error } = await admin.from("inv_slack_trends").select("id, numero, inventario_id, canal, thread_ts, aprovacao_ts, responsaveis, status").eq("id", data.trendId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!t) throw new Error("Trend não encontrada.");
    if (t.status !== "PENDENTE") throw new Error(`Esta Trend já foi ${t.status === "APROVADO" ? "aprovada" : "reprovada"}.`);
    const resp: string[] = t.responsaveis ?? [];
    if (resp.length ? !resp.includes(userId) : !(await supabase.rpc("is_gestor", { _user_id: userId })).data) {
      throw new Error("Só o responsável indicado na Trend pode aprovar ou reprovar este ajuste.");
    }
    const agora = new Date();
    // só grava se ainda estiver pendente (evita duas decisões ao mesmo tempo)
    const { data: upd, error: eUpd } = await admin.from("inv_slack_trends").update({
      status: data.decisao, decidido_por: userId, decidido_em: agora.toISOString(), comentario: data.comentario || null,
    }).eq("id", t.id).eq("status", "PENDENTE").select("id");
    if (eUpd) throw new Error(eUpd.message);
    if (!upd?.length) throw new Error("Esta Trend acabou de ser decidida por outra pessoa.");
    await admin.from("auditoria").insert({
      entidade: "inv_slack_trends", entidade_id: t.id, acao: data.decisao === "APROVADO" ? "TREND_AJUSTE_APROVADO" : "TREND_AJUSTE_REPROVADO",
      usuario: userId, observacao: `Trend #${t.numero}${data.comentario ? `: ${data.comentario}` : ""}`,
    }).then(() => null, () => null);

    let slackOk = true;
    if (conectado() && t.thread_ts) {
      try {
        const { data: p } = await admin.from("profiles").select("nome, email").eq("id", userId).maybeSingle();
        const quem = await mencao(p?.email ?? null, p?.nome || p?.email || "responsável");
        const msg = blocosDecisao(data.decisao === "APROVADO", quem, agora, data.comentario || null);
        if (t.aprovacao_ts) { try { await slack("chat.update", { channel: t.canal, ts: t.aprovacao_ts, ...msg }); } catch { /* segue com a resposta */ } }
        await slack("chat.postMessage", { channel: t.canal, thread_ts: t.thread_ts, reply_broadcast: true, ...msg });
      } catch { slackOk = false; }
    }
    return { ok: true, numero: t.numero as number, slackOk };
  });
