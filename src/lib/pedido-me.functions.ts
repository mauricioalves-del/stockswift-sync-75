// Pedidos no Melhor Envio a partir da cotação em lote (servidor): remetente, carrinho, compra de etiquetas
// (saldo da conta Melhor Envio), geração, impressão e rastreio. Tudo pela gestão.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { catalogoDoLote, lerTermico } from "./cotacao-lote";
import { lerRemetente, montarPedidos, pendenciasPedido, servicoIdDe, statusDoMe, type Remetente } from "./pedido-me";

const uuid = (v: unknown) => /^[0-9a-f-]{36}$/i.test(String(v ?? ""));
const ids = (v: unknown) => { const a = Array.isArray(v) ? v.map(String).filter(uuid) : []; if (!a.length || a.length > 500) throw new Error("Selecione de 1 a 500 entregas."); return a; };

async function exigirGestor(context: any) {
  const { data } = await (context.supabase as any).rpc("is_gestor", { _user_id: context.userId });
  if (data !== true) throw new Error("Somente a gestão gera pedidos no Melhor Envio.");
}
async function adm() { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin as any; }
async function me() { return (await import("./melhor-envio.server")).chamarMelhorEnvio; }
async function remetente(): Promise<Remetente> {
  const a = await adm();
  return lerRemetente((await a.from("app_config").select("valor").eq("chave", "log_remetente").maybeSingle()).data?.valor ?? null);
}
const pedidosDe = (it: any): any[] => (Array.isArray(it.me_pedidos) ? it.me_pedidos : []);

export const lerRemetenteMe = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await exigirGestor(context);
  let saldo: number | null = null;
  try { const b: any = await (await me())("/api/v2/me/balance"); saldo = Number(b?.balance ?? b?.data?.balance); if (!Number.isFinite(saldo)) saldo = null; } catch { /* sem saldo */ }
  return { remetente: await remetente(), saldo };
});

export const salvarRemetenteMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: Record<string, unknown>) => lerRemetente(d ?? {}))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const a = await adm();
    const r = await a.from("app_config").upsert({ chave: "log_remetente", valor: data }, { onConflict: "chave" });
    if (r.error) throw new Error(r.error.message);
    return data;
  });

/** Sugere o remetente com os dados da conta do Melhor Envio (empresa, telefone, e-mail). */
export const remetenteDaContaMe = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await exigirGestor(context);
  const call = await me(); const atual = await remetente();
  const conta: any = await call("/api/v2/me");
  let emp: any = null; try { const c: any = await call("/api/v2/me/companies"); emp = (Array.isArray(c) ? c : c?.data ?? [])[0] ?? null; } catch { /* sem empresa */ }
  return lerRemetente({
    ...atual,
    nome: emp?.name || emp?.company_name || atual.nome,
    cnpj: emp?.document || emp?.company_document || atual.cnpj,
    ie: emp?.state_register || atual.ie,
    telefone: conta?.phone?.phone || conta?.phone || atual.telefone,
    email: emp?.email || conta?.email || atual.email,
  });
});

/** Coloca a entrega no carrinho do Melhor Envio (um pedido por volume). Não paga nada. */
export const gerarPedidoMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemId: string }) => { if (!uuid(d?.itemId)) throw new Error("Entrega inválida."); return d; })
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const a = await adm();
    const { data: it } = await a.from("log_lote_itens").select("*, lote:log_lotes_cotacao(numero, nome, parametros)").eq("id", data.itemId).maybeSingle();
    if (!it) throw new Error("Entrega não encontrada.");
    if (pedidosDe(it).some((p) => p.status !== "CANCELADA")) return { ok: false, erro: "Esta entrega já tem pedido no Melhor Envio." };
    const rem = await remetente();
    const sid = servicoIdDe(it.cotacoes, it);
    const pend = pendenciasPedido(it, rem, sid);
    if (pend.length) { const msg = `Falta: ${pend.join("; ")}`; await a.from("log_lote_itens").update({ me_erro: msg }).eq("id", it.id); return { ok: false, erro: msg }; }
    const rotulo = `Lote ${it.lote?.numero ?? ""} · linha ${it.linha}${it.pedido ? ` · pedido ${it.pedido}` : ""}`;
    const corpos = montarPedidos(it, catalogoDoLote(it.lote?.parametros), lerTermico(it.lote?.parametros?.termico), rem, sid!, rotulo);
    const call = await me(); const feitos: any[] = [];
    try {
      for (const body of corpos) {
        const r: any = await call("/api/v2/me/cart", { method: "POST", body });
        feitos.push({ id: String(r?.id ?? ""), protocolo: r?.protocol ?? null, preco: Number(r?.price ?? 0) || null, status: "CARRINHO" });
      }
    } catch (e: any) {
      // desfaz o que entrou no carrinho para não deixar pedido pela metade
      for (const f of feitos) { try { await call(`/api/v2/me/cart/${f.id}`, { method: "DELETE" }); } catch { /* segue */ } }
      const msg = String(e?.message ?? e).slice(0, 500);
      await a.from("log_lote_itens").update({ me_erro: msg }).eq("id", it.id);
      return { ok: false, erro: msg };
    }
    await a.from("log_lote_itens").update({ me_pedidos: feitos, me_status: "CARRINHO", me_erro: null }).eq("id", it.id);
    return { ok: true, pedidos: feitos.length, valor: feitos.reduce((s, f) => s + (f.preco ?? 0), 0) };
  });

async function itensComPedidos(itemIds: string[]) {
  const a = await adm();
  const { data } = await a.from("log_lote_itens").select("id, me_pedidos, me_status").in("id", itemIds);
  return (data ?? []) as any[];
}

/** Compra as etiquetas no carrinho com o saldo da conta do Melhor Envio e gera as etiquetas. */
export const comprarEtiquetasMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemIds: string[] }) => ({ itemIds: ids(d?.itemIds) }))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const a = await adm(); const call = await me();
    const its = (await itensComPedidos(data.itemIds)).filter((i) => i.me_status === "CARRINHO");
    const orders = its.flatMap((i) => pedidosDe(i).filter((p) => p.status === "CARRINHO").map((p) => p.id));
    if (!orders.length) throw new Error("Nenhuma das entregas selecionadas está no carrinho.");
    const ck: any = await call("/api/v2/me/shipment/checkout", { method: "POST", body: { orders } });
    let status = "PAGA", aviso: string | null = null;
    try { await call("/api/v2/me/shipment/generate", { method: "POST", body: { orders } }); status = "GERADA"; }
    catch (e: any) { aviso = `Pagas, mas a geração das etiquetas falhou: ${String(e?.message ?? e).slice(0, 200)}. Tente "Atualizar status" em alguns minutos.`; }
    for (const i of its) await a.from("log_lote_itens").update({ me_status: status, me_pedidos: pedidosDe(i).map((p) => ({ ...p, status })), me_erro: aviso }).eq("id", i.id);
    return { pedidos: orders.length, entregas: its.length, total: Number(ck?.purchase?.total ?? ck?.total ?? 0) || null, status, aviso };
  });

/** Link do PDF das etiquetas (geradas) para imprimir. */
export const imprimirEtiquetasMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemIds: string[] }) => ({ itemIds: ids(d?.itemIds) }))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const orders = (await itensComPedidos(data.itemIds)).filter((i) => ["GERADA", "POSTADA"].includes(i.me_status)).flatMap((i) => pedidosDe(i).map((p) => p.id));
    if (!orders.length) throw new Error("Nenhuma etiqueta gerada nas entregas selecionadas.");
    const r: any = await (await me())("/api/v2/me/shipment/print", { method: "POST", body: { mode: "public", orders } });
    if (!r?.url) throw new Error("O Melhor Envio não devolveu o link das etiquetas.");
    return { url: String(r.url), etiquetas: orders.length };
  });

/** Atualiza status e código de rastreio a partir do Melhor Envio. */
export const atualizarPedidosMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemIds: string[] }) => ({ itemIds: ids(d?.itemIds) }))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const a = await adm(); const call = await me(); let n = 0;
    for (const i of (await itensComPedidos(data.itemIds)).filter((x) => pedidosDe(x).length)) {
      const ps = [];
      for (const p of pedidosDe(i)) {
        try { const o: any = await call(`/api/v2/me/orders/${p.id}`); ps.push({ ...p, status: statusDoMe(o?.status), rastreio: o?.tracking ?? p.rastreio ?? null, protocolo: o?.protocol ?? p.protocolo }); }
        catch { ps.push(p); }
      }
      const ordem = ["CARRINHO", "PAGA", "GERADA", "POSTADA", "NAO_ENTREGUE", "ENTREGUE"];
      const vivos = ps.filter((p) => p.status !== "CANCELADA");
      const status = vivos.length ? vivos.map((p) => p.status).sort((x, y) => ordem.indexOf(x) - ordem.indexOf(y))[0] : "CANCELADA";
      const rastreio = vivos.map((p) => p.rastreio).filter(Boolean).join(", ") || null;
      await a.from("log_lote_itens").update({ me_pedidos: ps, me_status: status, me_rastreio: rastreio }).eq("id", i.id); n++;
    }
    return { atualizadas: n };
  });

/** Tira do carrinho do Melhor Envio (só pedidos ainda não pagos). */
export const removerDoCarrinhoMe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { itemIds: string[] }) => ({ itemIds: ids(d?.itemIds) }))
  .handler(async ({ data, context }) => {
    await exigirGestor(context);
    const a = await adm(); const call = await me(); let n = 0;
    for (const i of (await itensComPedidos(data.itemIds)).filter((x) => x.me_status === "CARRINHO")) {
      for (const p of pedidosDe(i)) { try { await call(`/api/v2/me/cart/${p.id}`, { method: "DELETE" }); } catch { /* já removido */ } }
      await a.from("log_lote_itens").update({ me_pedidos: [], me_status: null, me_erro: null }).eq("id", i.id); n++;
    }
    return { removidas: n };
  });
