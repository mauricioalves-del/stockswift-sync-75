// Acompanhamento da rota própria: link do motorista (sem login, por token da rota) com a rota inteira em ordem,
// navegação parada a parada, baixa de cada entrega e envio da posição do carro; a gestão gera os links.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { agruparParadas } from "./rota-propria";

const uuid = (v: unknown) => /^[0-9a-f-]{36}$/i.test(String(v ?? ""));
const tokenOk = (v: unknown) => /^[A-Za-z0-9_-]{24,64}$/.test(String(v ?? ""));
const num = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const DIAS_VALIDADE = 3; // o link vale até 3 dias depois do dia da rota

async function admin() { const { supabaseAdmin } = await import("@/integrations/supabase/client.server"); return supabaseAdmin as any; }
function novoToken() { const b = new Uint8Array(24); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }

/** Rota do token, se o link ainda vale. */
async function rotaDoToken(adm: any, token: string) {
  if (!tokenOk(token)) throw new Error("Link inválido.");
  const { data: r } = await adm.from("log_lote_rotas").select("*").eq("token_motorista", token).maybeSingle();
  if (!r) throw new Error("Link inválido ou substituído por um novo planejamento. Peça o link atualizado à logística.");
  if (r.dia) { const lim = new Date(`${r.dia}T12:00:00Z`); lim.setUTCDate(lim.getUTCDate() + DIAS_VALIDADE); if (hojeSP() > lim.toISOString().slice(0, 10)) throw new Error("Este link expirou."); }
  return r;
}
/** Nome de quem faz a rota: o motorista escolhido na rota ou o da equipe do lote pelo número do carro. */
async function nomeMotorista(adm: any, r: any) {
  let id: string | null = r.motorista_id ?? null;
  if (!id) {
    const { data: l } = await adm.from("log_lotes_cotacao").select("parametros").eq("id", r.lote_id).maybeSingle();
    const o = l?.parametros?.rota_operador ?? {}; const eq: string[] = Array.isArray(o.equipe) && o.equipe.length ? o.equipe.map(String) : ["NELSON"];
    const lista = r.regiao === "INTERIOR" && eq.some((x) => x !== "NELSON") ? eq.filter((x) => x !== "NELSON") : eq;
    id = lista[(Math.max(1, Number(r.veiculo ?? 1)) - 1) % Math.max(1, lista.length)] ?? "NELSON";
  }
  if (id === "NELSON") return "Nelson";
  const { data: m } = await adm.from("log_motoristas").select("nome").eq("id", id).maybeSingle();
  return m?.nome ?? "Motorista";
}

/** Gestão: cria (ou devolve) o link do motorista de cada rota do lote. */
export const gerarLinksMotoristas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { loteId: string; rotaId?: string; novo?: boolean }) => { if (!d || !uuid(d.loteId) || (d.rotaId && !uuid(d.rotaId))) throw new Error("Lote inválido."); return { loteId: d.loteId, rotaId: d.rotaId ?? null, novo: !!d.novo }; })
  .handler(async ({ data, context }) => {
    const { data: g } = await (context.supabase as any).rpc("is_gestor", { _user_id: context.userId });
    if (g !== true) throw new Error("Somente a gestão gera os links dos motoristas.");
    const adm = await admin();
    let q = adm.from("log_lote_rotas").select("id, token_motorista").eq("lote_id", data.loteId);
    if (data.rotaId) q = q.eq("id", data.rotaId);
    const { data: rs } = await q;
    const out: Record<string, string> = {};
    for (const r of (rs ?? []) as any[]) {
      let t = r.token_motorista as string | null;
      if (!t || data.novo) { t = novoToken(); const u = await adm.from("log_lote_rotas").update({ token_motorista: t }).eq("id", r.id); if (u.error) throw new Error(u.error.message); }
      out[r.id] = t!;
    }
    return out;
  });

/** Motorista: a rota inteira em ordem de paradas (pedidos no mesmo endereço juntos). */
export const rotaDoMotorista = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string }) => { if (!d || !tokenOk(d.token)) throw new Error("Link inválido."); return { token: d.token }; })
  .handler(async ({ data }) => {
    const adm = await admin();
    const r = await rotaDoToken(adm, data.token);
    const [{ data: its }, { data: cfg }, motorista] = await Promise.all([
      adm.from("log_lote_itens").select("id, linha, cliente, pedido, endereco, numero, complemento, bairro, cidade, uf, cep, lat, lng, rota_seq, rota_eta, entrega_status, entrega_em, entrega_recebedor, entrega_documento, entrega_obs, entrega_foto").eq("rota_id", r.id).order("rota_seq"),
      adm.from("app_config").select("valor").eq("chave", "log_origem").maybeSingle(),
      nomeMotorista(adm, r),
    ]);
    const o = (cfg as any)?.valor ?? {};
    const ps = ((its ?? []) as any[]).filter((i) => i.lat != null && i.lng != null);
    const paradas = agruparParadas(ps).map((g, k) => {
      const a = g.itens[0];
      return { n: k + 1, lat: g.lat, lng: g.lng, eta: a.rota_eta, endereco: [a.endereco, a.numero].filter(Boolean).join(", "), bairro: a.bairro, cidade: a.cidade, uf: a.uf, cep: a.cep,
        itens: g.itens.map((i: any) => ({ id: i.id, linha: i.linha, cliente: i.cliente, pedido: i.pedido, complemento: i.complemento, status: i.entrega_status ?? null, em: i.entrega_em, recebedor: i.entrega_recebedor, documento: i.entrega_documento, obs: i.entrega_obs, comFoto: !!i.entrega_foto })) };
    });
    return {
      rota: { id: r.id, ordem: r.ordem, dia: r.dia, saida: r.saida, retorno: r.retorno, km_total: r.km_total, duracao_min: r.duracao_min, regiao: r.regiao, setor: r.setor, geometria: r.geometria, iniciada_em: r.iniciada_em, concluida_em: r.concluida_em, motorista },
      origem: { nome: String(o.nome ?? "Fábrica"), endereco: o.endereco ?? null, lat: Number(o.lat), lng: Number(o.lng) },
      paradas,
    };
  });

/** Motorista: posição atual do carro (o app manda enquanto a página está aberta). */
export const enviarPosicaoMotorista = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; lat: number; lng: number; precisao?: number | null }) => {
    if (!d || !tokenOk(d.token)) throw new Error("Link inválido.");
    const lat = num(d.lat), lng = num(d.lng);
    if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error("Posição inválida.");
    return { token: d.token, lat, lng, precisao: num(d.precisao) };
  })
  .handler(async ({ data }) => {
    const adm = await admin();
    const r = await rotaDoToken(adm, data.token);
    if (r.concluida_em) return { ok: true, concluida: true };
    const agora = new Date().toISOString();
    await adm.from("log_lote_rotas").update({ pos_lat: data.lat, pos_lng: data.lng, pos_precisao: data.precisao, pos_em: agora, ...(r.iniciada_em ? {} : { iniciada_em: agora }) }).eq("id", r.id);
    // trilha: no máximo um ponto a cada 20 s por rota
    const { data: ult } = await adm.from("log_rota_posicoes").select("em").eq("rota_id", r.id).order("em", { ascending: false }).limit(1);
    if (!ult?.[0] || Date.now() - new Date(ult[0].em).getTime() > 20_000) await adm.from("log_rota_posicoes").insert({ rota_id: r.id, lat: data.lat, lng: data.lng, precisao: data.precisao });
    return { ok: true, concluida: false };
  });

export const BUCKET_ENTREGAS = "entregas-fotos";
const FOTO_MAX = 3_000_000; // ~2,2 MB de JPEG em base64 (a página reduz a foto para ~1280 px antes de enviar)
/** "data:image/jpeg;base64,..." → bytes, ou erro se não for uma foto válida. */
function fotoDe(v: unknown) {
  const m = String(v ?? "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  if (m[2].length > FOTO_MAX) throw new Error("Foto muito grande. Tire outra foto.");
  const bin = atob(m[2]); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, tipo: `image/${m[1]}`, ext: m[1] === "jpeg" ? "jpg" : m[1] };
}

/** Motorista: baixa das entregas de uma parada. Entregue exige a foto do comprovante e o nome de quem recebeu; não
 *  entregue exige o motivo (foto opcional, ex.: fachada). Desfazer apaga a baixa. Fecha a rota quando todas têm baixa. */
export const marcarEntregaMotorista = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string; ids: string[]; status: "ENTREGUE" | "NAO_ENTREGUE" | null; recebedor?: string; documento?: string; obs?: string; foto?: string | null; lat?: number | null; lng?: number | null }) => {
    if (!d || !tokenOk(d.token) || !Array.isArray(d.ids) || !d.ids.length || !d.ids.every(uuid)) throw new Error("Entrega inválida.");
    if (d.status !== null && d.status !== "ENTREGUE" && d.status !== "NAO_ENTREGUE") throw new Error("Situação inválida.");
    const recebedor = String(d.recebedor ?? "").trim().slice(0, 120);
    if (d.status === "ENTREGUE" && recebedor.length < 2) throw new Error("Informe o nome de quem recebeu.");
    if (d.status === "NAO_ENTREGUE" && !String(d.obs ?? "").trim()) throw new Error("Informe o motivo da não entrega.");
    const foto = d.status ? fotoDe(d.foto) : null;
    if (d.status === "ENTREGUE" && !foto) throw new Error("Tire a foto do comprovante da entrega.");
    return { token: d.token, ids: d.ids.slice(0, 50), status: d.status, recebedor: recebedor || null, documento: String(d.documento ?? "").trim().slice(0, 40) || null,
      obs: String(d.obs ?? "").trim().slice(0, 500) || null, foto, lat: num(d.lat), lng: num(d.lng) };
  })
  .handler(async ({ data }) => {
    const adm = await admin();
    const r = await rotaDoToken(adm, data.token);
    const agora = new Date().toISOString();
    // foto do comprovante: uma por parada (vale para todos os pedidos entregues juntos no endereço)
    let fotoPath: string | null = null;
    if (data.foto) {
      fotoPath = `${r.lote_id}/${r.id}/${Date.now()}-${data.ids[0]}.${data.foto.ext}`;
      const up = await adm.storage.from(BUCKET_ENTREGAS).upload(fotoPath, data.foto.bytes, { contentType: data.foto.tipo, upsert: false });
      if (up.error) throw new Error(`Não consegui salvar a foto: ${up.error.message}`);
    }
    const upd = data.status ? { entrega_status: data.status, entrega_em: agora, entrega_recebedor: data.recebedor, entrega_documento: data.documento, entrega_obs: data.obs, entrega_foto: fotoPath, entrega_lat: data.lat, entrega_lng: data.lng }
      : { entrega_status: null, entrega_em: null, entrega_recebedor: null, entrega_documento: null, entrega_obs: null, entrega_foto: null, entrega_lat: null, entrega_lng: null };
    const u = await adm.from("log_lote_itens").update(upd).eq("rota_id", r.id).in("id", data.ids).select("id");
    if (u.error) throw new Error(u.error.message);
    if (!u.data?.length) throw new Error("Essa entrega não é desta rota.");
    const { data: its } = await adm.from("log_lote_itens").select("entrega_status").eq("rota_id", r.id);
    const todas = ((its ?? []) as any[]).every((i) => i.entrega_status);
    await adm.from("log_lote_rotas").update({ ...(r.iniciada_em ? {} : { iniciada_em: agora }), concluida_em: todas ? agora : null }).eq("id", r.id);
    return { ok: true, concluida: todas };
  });
