import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { blocosFormalizacao, PAPEL_FORMALIZACAO, resumirInventario, type CustosOficiais, textoDecisao, textoExecutivo, textosDivergencias, tituloTrendInventario, type ItemInv, type LinhaFormalizacao } from "./inventario-slack";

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

const quandoBR = (d: string | null) => (d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null);
const chaveTarefa = (trendId: string, userId: string) => `trend-inv:${trendId}:${userId}`;

/** Cria a tarefa no sino do responsável (mesmo modelo das assinaturas dos fechamentos). */
async function criarTarefa(admin: any, t: { id: string; numero: number }, inv: { numero: number; almoxarifado: string }, a: { userId: string; papel: string }, nome: string, divergentes: number, valor: number) {
  const chave = chaveTarefa(t.id, a.userId);
  const { data: ja } = await admin.from("tarefas_operacionais").select("id").eq("sku_ou_local", chave).in("status", ["Pendente", "EmAndamento", "Atrasada"]).limit(1);
  if (ja?.length) return;
  await admin.from("tarefas_operacionais").insert({
    titulo: `Formalizar ajuste do inventário #${inv.numero} — ${inv.almoxarifado}`,
    descricao: `Aprovação pendente como ${PAPEL_FORMALIZACAO[a.papel] ?? a.papel} (Trend #${t.numero} no Slack): ${divergentes} SKU(s) divergente(s), R$ ${valor.toFixed(2).replace(".", ",")} em valor divergente.`,
    status: "Pendente", prioridade: "Alta", recorrencia: "Unica", responsavel_tipo: "Pessoa", responsavel_id: a.userId, responsavel_label: nome,
    data_prevista: new Date().toISOString().slice(0, 10), link_rota: `/inventario-trend/${t.id}`, sku_ou_local: chave,
  }).then(() => null, () => null);
}
async function concluirTarefas(admin: any, trendId: string, userId: string | null, obs: string) {
  let q = admin.from("tarefas_operacionais").update({ status: "Concluida", concluido_em: new Date().toISOString(), observacao: obs }).in("status", ["Pendente", "EmAndamento", "Atrasada"]);
  q = userId ? q.eq("sku_ou_local", chaveTarefa(trendId, userId)) : q.like("sku_ou_local", `trend-inv:${trendId}:%`);
  await q.then(() => null, () => null);
}

/** Linhas do fluxo (papel, pessoa, decisão) para a mensagem de formalização. */
async function linhasFluxo(admin: any, trendId: string, comMencao: boolean): Promise<LinhaFormalizacao[]> {
  const { data: ass } = await admin.from("inv_slack_trend_assinaturas").select("user_id, papel, decisao, decidido_em").eq("trend_id", trendId).order("id");
  const ids = [...new Set((ass ?? []).map((a: any) => a.user_id))];
  const { data: profs } = ids.length ? await admin.from("profiles").select("id, nome, email").in("id", ids) : { data: [] };
  const pm = new Map<string, any>((profs ?? []).map((p: any) => [p.id, p]));
  const out: LinhaFormalizacao[] = [];
  for (const a of ass ?? []) {
    const p = pm.get(a.user_id); const nome = p?.nome || p?.email || "usuário";
    out.push({ papel: a.papel, quem: comMencao && !a.decisao ? await mencao(p?.email ?? null, nome) : `*${nome}*`, decisao: a.decisao, quando: quandoBR(a.decidido_em) });
  }
  return out;
}

const schemaEnviar = z.object({
  inventarioId: z.string().uuid(),
  canal: z.string().trim().min(1).max(120).refine((c) => !/^https?:\/\//i.test(c) && !c.includes("hooks.slack.com"), "Informe o canal do Slack (nome ou ID), não o link de webhook."),
  assinantes: z.array(z.object({ userId: z.string().uuid(), papel: z.enum(["Diretor_Operacoes", "Coordenador_Financeiro", "Responsavel_Departamento", "Adicional"]), origem: z.string().max(60).optional() })).min(1, "Inclua ao menos um responsável no fluxo de formalização.").max(15),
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
    const { data: inv, error: eInv } = await admin.from("inv_inventarios").select("id, numero, titulo, almoxarifado, status, fechamento_id").eq("id", data.inventarioId).maybeSingle();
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
    // Base única de valores: o fechamento oficial do inventário (custo contábil), quando já foi gerado.
    let oficial: CustosOficiais | null = null;
    {
      const base = admin.from("atlas_fechamentos_inventario").select("id");
      const { data: fs } = await (inv.fechamento_id ? base.eq("id", inv.fechamento_id) : base.like("arquivo_origem", `Contagem de Inventário #${inv.numero} ·%`)).order("id", { ascending: false }).limit(1);
      const fid = fs?.[0]?.id as number | undefined;
      if (fid) {
        const { data: fi, error: eFi } = await admin.from("atlas_itens_fechamento").select("sku, custo_unitario_usado").eq("fechamento_id", fid);
        if (eFi) throw new Error(eFi.message);
        oficial = { fechamentoId: fid, custos: new Map((fi ?? []).map((x: any) => [String(x.sku ?? "").trim().replace(/^0+/, ""), x.custo_unitario_usado == null ? null : Number(x.custo_unitario_usado)])) };
      }
    }
    const resumo = resumirInventario(itens, oficial);
    if (!resumo.skusAvaliados) throw new Error("Nenhum SKU com contagem completa ainda: não há resultado para enviar.");

    const vistos = new Set<string>();
    const assinantes = data.assinantes.filter((a) => { const k = `${a.userId}|${a.papel}`; if (vistos.has(k)) return false; vistos.add(k); return true; });
    const responsaveis = Array.from(new Set(assinantes.map((a) => a.userId)));
    const ids = Array.from(new Set([userId, ...responsaveis]));
    const { data: profs } = await admin.from("profiles").select("id, nome, email").in("id", ids);
    const prof = new Map<string, { nome: string; email: string | null }>((profs ?? []).map((p: any) => [p.id, { nome: p.nome || p.email || "usuário", email: p.email ?? null }]));
    const mencoes: string[] = [];
    for (const r of responsaveis) { const p = prof.get(r); if (p) mencoes.push(await mencao(p.email, p.nome)); }
    const eu = prof.get(userId);
    const enviadoPor = eu ? await mencao(eu.email, eu.nome) : "gestão";

    const { divergencias, ...semLista } = resumo;
    const { data: reg, error: eReg } = await admin.from("inv_slack_trends").insert({
      inventario_id: inv.id, canal: data.canal, observacao: data.observacao || null, responsaveis, enviado_por: userId,
      resumo: { ...semLista, divergencias: divergencias.slice(0, 500) },
    }).select("id, numero").single();
    if (eReg) throw new Error(eReg.message);
    const { error: eAss } = await admin.from("inv_slack_trend_assinaturas").insert(assinantes.map((a) => ({ trend_id: reg.id, user_id: a.userId, papel: a.papel, origem: a.origem ?? null, adicionado_por: userId })));
    if (eAss) { await admin.from("inv_slack_trends").update({ erro: eAss.message }).eq("id", reg.id); throw new Error(eAss.message); }

    try {
      const raiz = await slack("chat.postMessage", { channel: data.canal, text: tituloTrendInventario(reg.numero, inv), unfurl_links: false });
      const ts = raiz.ts as string, ch = raiz.channel as string;
      await admin.from("inv_slack_trends").update({ thread_ts: ts, canal: ch }).eq("id", reg.id);
      await slack("chat.postMessage", { channel: ch, thread_ts: ts, text: textoExecutivo(resumo, { status: STATUS[inv.status] ?? inv.status, mencoes, observacao: data.observacao, enviadoPor }) });
      for (const t of textosDivergencias(resumo)) await slack("chat.postMessage", { channel: ch, thread_ts: ts, text: t });
      const url = `${origemSegura(data.origem)}/inventario-trend/${reg.id}`;
      const ap = await slack("chat.postMessage", { channel: ch, thread_ts: ts, ...blocosFormalizacao(url, resumo, await linhasFluxo(admin, reg.id, true), null) });
      let link: string | null = null;
      try { const p = await slack(`chat.getPermalink?channel=${encodeURIComponent(ch)}&message_ts=${encodeURIComponent(ts)}`, {}); link = p.permalink ?? null; } catch { /* opcional */ }
      await admin.from("inv_slack_trends").update({ aprovacao_ts: ap.ts, link }).eq("id", reg.id);
      // canal usado fica como padrão para a próxima Trend de inventário
      for (const a of assinantes) await criarTarefa(admin, reg, inv, a, prof.get(a.userId)?.nome ?? "responsável", resumo.divergentes, resumo.valorDivergente);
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

async function carregarTrend(admin: any, id: string) {
  const { data: t, error } = await admin.from("inv_slack_trends").select("id, numero, inventario_id, canal, thread_ts, aprovacao_ts, status, resumo, erro").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!t) throw new Error("Trend não encontrada.");
  return t;
}
/** Atualiza a mensagem do fluxo na Trend (status de cada responsável; sem botões quando encerrado). */
async function atualizarMensagem(admin: any, t: any, final: "APROVADO" | "REPROVADO" | null, origem: string) {
  if (!conectado() || !t.aprovacao_ts) return;
  const msg = blocosFormalizacao(`${origem}/inventario-trend/${t.id}`, t.resumo, await linhasFluxo(admin, t.id, !final), final);
  await slack("chat.update", { channel: t.canal, ts: t.aprovacao_ts, ...msg });
}

export const decidirTrendInventario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schemaDecidir.extend({ origem: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    if (data.decisao === "REPROVADO" && !data.comentario) throw new Error("Informe o motivo da reprovação.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const t = await carregarTrend(admin, data.trendId);
    if (t.erro) throw new Error("Esta Trend falhou no envio ao Slack e não pode ser formalizada.");
    if (t.status !== "PENDENTE") throw new Error(`A formalização desta Trend já foi encerrada (${t.status === "APROVADO" ? "aprovada" : "reprovada"}).`);
    const agora = new Date().toISOString();
    // grava a decisão em todas as linhas pendentes da pessoa (pode estar em mais de um papel)
    const { data: minhas, error: eUpd } = await admin.from("inv_slack_trend_assinaturas")
      .update({ decisao: data.decisao, comentario: data.comentario || null, decidido_em: agora })
      .eq("trend_id", t.id).eq("user_id", userId).is("decisao", null).select("papel");
    if (eUpd) throw new Error(eUpd.message);
    if (!minhas?.length) throw new Error("Você não tem aprovação pendente nesta Trend.");

    const { data: todas } = await admin.from("inv_slack_trend_assinaturas").select("decisao").eq("trend_id", t.id);
    const final: "APROVADO" | "REPROVADO" | null = data.decisao === "REPROVADO" ? "REPROVADO" : (todas ?? []).every((a: any) => a.decisao === "APROVADO") ? "APROVADO" : null;
    if (final) {
      await admin.from("inv_slack_trends").update({ status: final, decidido_por: userId, decidido_em: agora, comentario: data.comentario || null }).eq("id", t.id).eq("status", "PENDENTE");
      await concluirTarefas(admin, t.id, null, final === "APROVADO" ? "Concluída: ajuste aprovado por todos" : "Encerrada: ajuste reprovado");
    } else await concluirTarefas(admin, t.id, userId, "Concluída: aprovação registrada");
    await admin.from("auditoria").insert({
      entidade: "inv_slack_trends", entidade_id: t.id, acao: data.decisao === "APROVADO" ? "TREND_AJUSTE_APROVADO" : "TREND_AJUSTE_REPROVADO",
      usuario: userId, observacao: `Trend #${t.numero} · ${minhas.map((m: any) => PAPEL_FORMALIZACAO[m.papel] ?? m.papel).join(", ")}${data.comentario ? `: ${data.comentario}` : ""}`,
    }).then(() => null, () => null);

    let slackOk = true;
    if (conectado() && t.thread_ts) {
      try {
        const { data: p } = await admin.from("profiles").select("nome, email").eq("id", userId).maybeSingle();
        const quem = await mencao(p?.email ?? null, p?.nome || p?.email || "responsável");
        await slack("chat.postMessage", { channel: t.canal, thread_ts: t.thread_ts, text: textoDecisao(data.decisao === "APROVADO", quem, minhas[0].papel, new Date(agora), data.comentario || null) });
        await atualizarMensagem(admin, t, final, origemSegura(data.origem));
        if (final) await slack("chat.postMessage", { channel: t.canal, thread_ts: t.thread_ts, reply_broadcast: true,
          text: final === "APROVADO" ? `✅ *Formalização concluída:* ajuste do inventário aprovado por todos os responsáveis (Trend #${t.numero}).` : `⛔ *Formalização encerrada:* ajuste do inventário reprovado (Trend #${t.numero}).` });
      } catch { slackOk = false; }
    }
    return { ok: true, numero: t.numero as number, final, slackOk };
  });

const schemaAdicionar = z.object({
  trendId: z.string().uuid(),
  userId: z.string().uuid(),
  papel: z.enum(["Diretor_Operacoes", "Coordenador_Financeiro", "Responsavel_Departamento", "Adicional"]).default("Adicional"),
  origem: z.string().max(200).optional(),
});

/** Inclui uma pessoa no fluxo de formalização de uma Trend ainda aberta (gestão). */
export const adicionarAssinanteTrend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schemaAdicionar.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: gestor } = await supabase.rpc("is_gestor", { _user_id: userId });
    if (!gestor) throw new Error("Apenas a gestão pode incluir pessoas no fluxo.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const t = await carregarTrend(admin, data.trendId);
    if (t.erro || t.status !== "PENDENTE") throw new Error("A formalização desta Trend não está aberta.");
    const { error } = await admin.from("inv_slack_trend_assinaturas").insert({ trend_id: t.id, user_id: data.userId, papel: data.papel, origem: "Incluído no fluxo", adicionado_por: userId });
    if (error) throw new Error(error.code === "23505" ? "Essa pessoa já está no fluxo com esse papel." : error.message);
    const { data: lista } = await admin.from("inv_slack_trend_assinaturas").select("user_id").eq("trend_id", t.id);
    await admin.from("inv_slack_trends").update({ responsaveis: [...new Set((lista ?? []).map((a: any) => a.user_id))] }).eq("id", t.id);
    const { data: p } = await admin.from("profiles").select("nome, email").eq("id", data.userId).maybeSingle();
    const { data: inv } = await admin.from("inv_inventarios").select("numero, almoxarifado").eq("id", t.inventario_id).maybeSingle();
    await criarTarefa(admin, t, inv ?? { numero: 0, almoxarifado: "" }, { userId: data.userId, papel: data.papel }, p?.nome || p?.email || "responsável", Number(t.resumo?.divergentes ?? 0), Number(t.resumo?.valorDivergente ?? 0));
    let slackOk = true;
    if (conectado() && t.thread_ts) {
      try {
        const quem = await mencao(p?.email ?? null, p?.nome || p?.email || "responsável");
        await slack("chat.postMessage", { channel: t.canal, thread_ts: t.thread_ts, text: `➕ ${quem} foi incluído(a) no fluxo de formalização como ${PAPEL_FORMALIZACAO[data.papel]}. Aprove ou reprove pelos botões da mensagem de formalização.` });
        await atualizarMensagem(admin, t, null, origemSegura(data.origem));
      } catch { slackOk = false; }
    }
    return { ok: true, slackOk };
  });
