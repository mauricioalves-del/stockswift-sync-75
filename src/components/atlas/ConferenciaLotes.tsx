// Validação de lotes de uma divergência (aberta pelo botão "Validar lotes" da Análise da IA): contagem física
// lote a lote do produto selecionado no almoxarifado, no padrão do inventário, com o endereço do WMS de cada lote
// (código × lote × almox). Confirmar resolve as divergências abertas do produto no almox como
// "Item Ajustado por Inventário", atualiza as posições do WMS e baixa a planilha Modelo_Inventário (Cont1 por lote).
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { CheckCircle2, Download, EyeOff, Layers, Loader2, MapPin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { CAB_MODELO } from "@/lib/inventario-correcao-lotes";
import { origemDoAlmox } from "@/lib/movimentados-ajuste-fefo";
import { logAtlas, normDiv, resolverDivergencia, type Base, type Div } from "@/lib/atlas-investigacao";

const sb = supabase as any;
export const HIP_AJUSTADO = "Item_Ajustado_Inventario";
type Conf = { id: number; sku: string; descricao: string | null; almoxarifado: string; origem_estoque: string; divergencia_ids: number[]; divergencia_qtd: number; status: string; total_sistema: number | null; total_contado: number | null; diferenca: number | null; criado_por_nome: string | null; criado_em: string; confirmado_por_nome: string | null; confirmado_em: string | null };
type Item = { id: number; conferencia_id: number; lote: string; validade: string | null; endereco: string | null; qtd_sistema: number; qtd_contada: number | null; lote_novo: boolean };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
const dBR = (s: string | null | undefined) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const th = "px-2 py-1.5 text-left text-[11px] font-semibold uppercase text-muted-foreground";

async function usuarioAtual(): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const { data: p } = u.user ? await sb.from("profiles").select("nome, email").eq("id", u.user.id).maybeSingle() : { data: null };
  return p?.nome || p?.email || u.user?.email || "Stock Savvy";
}
const numItem = (i: any): Item => ({ ...i, qtd_sistema: Number(i.qtd_sistema), qtd_contada: i.qtd_contada == null ? null : Number(i.qtd_contada) });

/** Planilha Modelo_Inventário (Cont1 por lote) + aba de detalhe com o endereço do WMS. */
function baixarPlanilha(conf: Conf, itens: Item[], nome: string) {
  const ord = [...itens].filter((i) => i.qtd_contada != null).sort((a, b) => (a.validade ?? "9999").localeCompare(b.validade ?? "9999") || a.lote.localeCompare(b.lote));
  const ws = XLSX.utils.aoa_to_sheet([CAB_MODELO, ...ord.map((i) => [conf.sku, conf.origem_estoque, i.lote, null, Number(i.qtd_contada)])]);
  ws["!cols"] = [{ wch: 14 }, { wch: 18 }, { wch: 24 }, { wch: 10 }, { wch: 10 }];
  const det = XLSX.utils.aoa_to_sheet([["Conferência", "SKU", "Produto", "Almox", "Endereço WMS", "Lote", "Validade", "Sistema", "Contado", "Diferença", "Lote novo", "Confirmado por", "Confirmado em"],
    ...itens.map((i) => [conf.id, conf.sku, conf.descricao ?? "", conf.origem_estoque, i.endereco ?? "", i.lote, i.validade ? dBR(i.validade) : "", i.qtd_sistema, i.qtd_contada, r3(Number(i.qtd_contada ?? 0) - i.qtd_sistema), i.lote_novo ? "sim" : "", conf.confirmado_por_nome ?? "", conf.confirmado_em ? dh(conf.confirmado_em) : ""])]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Modelo_Inventário"); XLSX.utils.book_append_sheet(wb, det, "Conferência");
  XLSX.writeFile(wb, nome);
}

export function ValidacaoLotes({ sku, almoxarifado, origemDiv, descricao, gestao, podeContar, onFechar, onResolvida }: {
  sku: string; almoxarifado: string; origemDiv?: string | null; descricao?: string | null; gestao: boolean; podeContar: boolean; onFechar: () => void; onResolvida: () => void;
}) {
  // Só divergências do mesmo controle da selecionada: contagem cíclica não resolve as do fechamento de inventário (e vice-versa).
  const doFechamento = origemDiv === "fechamento_inventario";
  const qc = useQueryClient();
  const origem = origemDoAlmox(almoxarifado);
  const chaveQ = ["validacao-lotes", sku, almoxarifado, doFechamento];
  const q = useQuery({
    queryKey: chaveQ,
    queryFn: async () => {
      const [divs, confs, ends] = await Promise.all([
        sb.from("atlas_divergencias").select("id, sku, almoxarifado, categoria_produto, data_deteccao, saldo_sistema, divergencia_qtd, valor_estimado, status, observacao_origem, hipotese_regras, hipotese_confirmada, origem").eq("sku", sku).eq("almoxarifado", almoxarifado).neq("status", "Resolvida").or(doFechamento ? "origem.eq.fechamento_inventario" : "origem.is.null,origem.neq.fechamento_inventario").order("id"),
        sb.from("atlas_conf_lotes").select("*").eq("sku", sku).eq("almoxarifado", almoxarifado).neq("status", "cancelada").order("id", { ascending: false }).limit(20),
        sb.from("wms_enderecos").select("codigo").eq("almoxarifado", origem).eq("ativo", true).order("codigo"),
      ]);
      if (divs.error) throw divs.error; if (confs.error) throw confs.error;
      const cs = (confs.data ?? []).map((c: any) => ({ ...c, divergencia_ids: (c.divergencia_ids ?? []).map(Number), divergencia_qtd: Number(c.divergencia_qtd) })) as Conf[];
      return { divs: (divs.data ?? []) as any[], rascunho: cs.find((c) => c.status === "rascunho") ?? null, confirmadas: cs.filter((c) => c.status === "confirmada"), enderecos: ((ends.data ?? []) as any[]).map((e) => e.codigo as string) };
    },
  });
  const [abrindo, setAbrindo] = useState(false);
  const divs = q.data?.divs ?? [];
  const divTotal = r3(divs.reduce((s, d) => s + (Number(d.divergencia_qtd) || 0), 0));
  const valor = divs.reduce((s, d) => s + (Number(d.valor_estimado) || 0), 0);
  const conf = q.data?.rascunho ?? null;

  async function iniciar() {
    if (!podeContar) { toast.error("Seu perfil é somente consulta."); return; }
    setAbrindo(true);
    try {
      const all: any[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from("estoque_sistemico").select("lote, quantidade, data_validade, descricao").eq("id_produto", sku).eq("origem", origem).neq("quantidade", 0).order("id").range(de, de + 999);
        if (error) throw error; all.push(...(data ?? [])); if (!data || data.length < 1000) break;
      }
      const lotes = new Map<string, { lote: string; validade: string | null; qtd: number }>();
      for (const e of all) { const k = String(e.lote ?? "").trim(); const l = lotes.get(k) ?? { lote: k, validade: e.data_validade ?? null, qtd: 0 }; l.qtd = r3(l.qtd + (Number(e.quantidade) || 0)); if (e.data_validade && (!l.validade || e.data_validade < l.validade)) l.validade = e.data_validade; lotes.set(k, l); }
      // Endereço de cada lote pelo WMS (código × lote × almox); sem posição do lote, onde o código costuma ficar.
      const { data: pos } = await sb.rpc("wms_posicoes", { p_almox: origem, p_codigos: [sku] });
      const doLote = new Map<string, string>(); let doSku: string | null = null; let maior = -1;
      const porEnd = new Map<string, number>();
      for (const p of (pos ?? []) as any[]) { if (!doLote.has(p.lote)) doLote.set(p.lote, p.endereco); porEnd.set(p.endereco, (porEnd.get(p.endereco) ?? 0) + Number(p.quantidade)); }
      for (const [e, qn] of porEnd) if (qn > maior) { maior = qn; doSku = e; }
      const { data: c, error } = await sb.from("atlas_conf_lotes").insert({ sku, descricao: descricao || all[0]?.descricao || null, almoxarifado, origem_estoque: origem, divergencia_ids: divs.map((d) => d.id), divergencia_qtd: divTotal, criado_por_nome: await usuarioAtual() }).select("id").single();
      if (error) throw error;
      if (lotes.size) {
        const { error: e2 } = await sb.from("atlas_conf_lotes_itens").insert([...lotes.values()].map((l) => ({ conferencia_id: c.id, lote: l.lote, validade: l.validade ? String(l.validade).slice(0, 10) : null, qtd_sistema: l.qtd, endereco: doLote.get(l.lote) ?? doSku })));
        if (e2) throw e2;
      }
      await qc.invalidateQueries({ queryKey: chaveQ });
    } catch (e: any) { toast.error(e?.message ?? String(e)); }
    setAbrindo(false);
  }

  return (
    <div className="rounded-xl border-2 border-amber-300 bg-amber-50/40 p-3 dark:border-amber-800 dark:bg-amber-950/10">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Layers className="size-5 text-amber-600" /><span className="text-base font-bold">Validação de lotes</span>
        <span className="text-xs text-muted-foreground">{sku} · {descricao ?? ""} · {origem} · padrão inventário (código × lote × almox)</span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onFechar}><X className="size-4" />Fechar</Button>
      </div>
      {q.isLoading ? <Loader2 className="mx-auto my-4 size-5 animate-spin" /> : q.error ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> : <>
        <div className="mb-2 text-xs text-muted-foreground">
          Divergências abertas deste produto no almox: {divs.length ? divs.map((d) => `#${d.id} (${num(Number(d.divergencia_qtd))})`).join(", ") : "nenhuma"} · total apontado <b className={divTotal < 0 ? "text-destructive" : "text-emerald-700"}>{divTotal > 0 ? "+" : ""}{num(divTotal)} un</b> · {valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
        </div>
        {conf ? <Contagem conf={conf} divs={divs} divTotal={divTotal} enderecos={q.data?.enderecos ?? []} gestao={gestao} podeContar={podeContar}
                  onMudou={() => qc.invalidateQueries({ queryKey: chaveQ })} onResolvida={onResolvida} />
          : <div className="flex flex-wrap items-center gap-3 rounded-md border bg-background p-3 text-sm">
              <span>Carrega os lotes com saldo no sistema e o endereço de cada um no WMS para a contagem física.</span>
              <Button size="sm" disabled={abrindo || !podeContar || !divs.length} onClick={iniciar}>{abrindo ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />}Iniciar contagem de lotes</Button>
            </div>}
        {!!q.data?.confirmadas.length && <Historico confs={q.data.confirmadas} />}
      </>}
    </div>
  );
}

function Contagem({ conf, divs, divTotal, enderecos, gestao, podeContar, onMudou, onResolvida }: {
  conf: Conf; divs: any[]; divTotal: number; enderecos: string[]; gestao: boolean; podeContar: boolean; onMudou: () => void; onResolvida: () => void;
}) {
  const qc = useQueryClient();
  const chave = ["validacao-lotes-itens", conf.id];
  const itQ = useQuery({ queryKey: chave, queryFn: async () => { const { data, error } = await sb.from("atlas_conf_lotes_itens").select("*").eq("conferencia_id", conf.id).order("id"); if (error) throw error; return ((data ?? []) as any[]).map(numItem); } });
  const [vals, setVals] = useState<Record<number, string>>({});
  const [ends, setEnds] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState<Set<number>>(new Set());
  const [cega, setCega] = useState(false);
  const [novo, setNovo] = useState({ lote: "", validade: "", endereco: "", qtd: "" });
  const [confirmando, setConfirmando] = useState(false);
  const [obs, setObs] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const listaId = `wms-end-${conf.id}`;

  const itens = useMemo(() => [...(itQ.data ?? [])].sort((a, b) => Number(a.lote_novo) - Number(b.lote_novo) || (a.validade ?? "9999").localeCompare(b.validade ?? "9999") || a.lote.localeCompare(b.lote)), [itQ.data]);
  const contada = (i: Item): number | null => { const v = vals[i.id]; if (v === undefined) return i.qtd_contada; const t = v.trim().replace(",", "."); return t === "" ? null : Number(t); };
  const endereco = (i: Item) => (ends[i.id] ?? i.endereco ?? "").trim().toUpperCase();
  const atuais = () => itens.map((i) => ({ ...i, qtd_contada: contada(i), endereco: endereco(i) || null }));
  const tot = useMemo(() => {
    const sis = r3(itens.reduce((s, i) => s + i.qtd_sistema, 0));
    const cont = r3(itens.reduce((s, i) => s + (contada(i) ?? 0), 0));
    const faltam = itens.filter((i) => contada(i) == null || Number.isNaN(contada(i))).length;
    const difLotes = itens.filter((i) => { const c = contada(i); return c != null && r3(c - i.qtd_sistema) !== 0; }).length;
    const semEnd = itens.filter((i) => (contada(i) ?? 0) > 0 && !endereco(i)).length;
    return { sis, cont, dif: r3(cont - sis), faltam, difLotes, semEnd };
  }, [itens, vals, ends]);
  const classif = tot.faltam ? null
    : tot.dif === 0 && tot.difLotes === 0 ? { t: "Sem diferença: físico igual ao sistema em todos os lotes", c: "border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-900/40 dark:text-slate-200" }
    : tot.dif === 0 ? { t: "Correção de lote: o total bate, a diferença está na distribuição entre lotes", c: "border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/30 dark:text-sky-200" }
    : tot.dif === divTotal ? { t: `Confirma a divergência apontada (${num(divTotal)} un)`, c: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" }
    : { t: `Diferente do apontado: contagem ${tot.dif > 0 ? "+" : ""}${num(tot.dif)} un × divergência ${num(divTotal)} un`, c: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" };

  async function gravar(i: Item, patch: Record<string, unknown>) {
    setSalvando((s) => new Set(s).add(i.id));
    const { error } = await sb.from("atlas_conf_lotes_itens").update({ ...patch, atualizado_em: new Date().toISOString() }).eq("id", i.id);
    setSalvando((s) => { const n = new Set(s); n.delete(i.id); return n; });
    if (error) toast.error(error.message); else qc.setQueryData(chave, (old: Item[] | undefined) => (old ?? []).map((x) => (x.id === i.id ? { ...x, ...patch } : x)));
  }
  function mudarQtd(i: Item, v: string) {
    setVals((s) => ({ ...s, [i.id]: v }));
    clearTimeout(timers.current[i.id]);
    timers.current[i.id] = setTimeout(() => salvarQtd(i, v), 700);
  }
  function salvarQtd(i: Item, v: string) {
    const t = v.trim().replace(",", "."); const qn = t === "" ? null : Number(t);
    if (qn != null && (Number.isNaN(qn) || qn < 0)) { toast.error(`Lote ${i.lote || "(sem lote)"}: quantidade inválida.`); return; }
    void gravar(i, { qtd_contada: qn });
  }
  async function addLote() {
    const lote = novo.lote.trim(); const qn = Number(novo.qtd.replace(",", "."));
    if (!lote) { toast.error("Informe o lote encontrado."); return; }
    if (itens.some((i) => i.lote.toLowerCase() === lote.toLowerCase())) { toast.error("Este lote já está na contagem."); return; }
    if (novo.qtd.trim() === "" || Number.isNaN(qn) || qn < 0) { toast.error("Informe a quantidade contada."); return; }
    const { error } = await sb.from("atlas_conf_lotes_itens").insert({ conferencia_id: conf.id, lote, validade: novo.validade || null, endereco: novo.endereco.trim().toUpperCase() || null, qtd_sistema: 0, qtd_contada: qn, lote_novo: true });
    if (error) { toast.error(error.message); return; }
    setNovo({ lote: "", validade: "", endereco: "", qtd: "" }); qc.invalidateQueries({ queryKey: chave });
  }
  async function removerLote(i: Item) {
    const { error } = await sb.from("atlas_conf_lotes_itens").delete().eq("id", i.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: chave });
  }
  async function cancelar() {
    if (!confirm(`Descartar a contagem de lotes #${conf.id}? As quantidades digitadas serão perdidas e as divergências continuam abertas.`)) return;
    const { error } = await sb.from("atlas_conf_lotes").update({ status: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", conf.id);
    if (error) toast.error(error.message); else onMudou();
  }
  async function confirmar() {
    setOcupado(true);
    try {
      const its = atuais();
      const usuario = await usuarioAtual();
      const { data: u } = await supabase.auth.getUser();
      const { data: abertasRaw, error: e0 } = await sb.from("atlas_divergencias").select("id, sku, almoxarifado, categoria_produto, data_deteccao, saldo_sistema, divergencia_qtd, valor_estimado, status, observacao_origem, hipotese_regras, hipotese_confirmada, origem").in("id", divs.map((d) => d.id));
      if (e0) throw e0;
      const abertas: Div[] = ((abertasRaw ?? []) as any[]).filter((d) => d.status !== "Resolvida").map(normDiv);
      const difL = its.filter((i) => r3(Number(i.qtd_contada ?? 0) - i.qtd_sistema) !== 0);
      const detalhe = difL.length ? difL.map((i) => `${i.lote || "(sem lote)"}${i.endereco ? ` @${i.endereco}` : ""}: ${num(i.qtd_sistema)} → ${num(i.qtd_contada)}`).join("; ") : "todos os lotes conferem com o sistema";
      const solucao = `Validação de lotes #${conf.id}: ${its.length} lote(s) contado(s), sistema ${num(tot.sis)} × físico ${num(tot.cont)} (${tot.dif > 0 ? "+" : ""}${num(tot.dif)}). Ajuste por inventário (Cont1 por lote) — ${detalhe}.${obs.trim() ? ` Obs.: ${obs.trim()}` : ""}`;
      const base = { pesos: new Map(), resolvidas: [] } as unknown as Base; // ajuste, não causa: não mexe no peso das hipóteses do motor
      const tempo = Math.max(1, Math.round((Date.now() - new Date(conf.criado_em).getTime()) / 60000));
      for (const d of abertas) await resolverDivergencia(base, d, HIP_AJUSTADO, solucao, usuario, tempo, usuario, { saldo_fisico: d.saldo_sistema != null ? r3(Number(d.saldo_sistema) + tot.dif) : undefined });
      // WMS: cada código × lote fica com o físico contado no endereço informado.
      const ref = `Validação de lotes #${conf.id}`; let semEnd = 0;
      for (const i of its) {
        const { data: r, error } = await sb.rpc("wms_registrar_contagem", { p_almox: conf.origem_estoque, p_codigo: conf.sku, p_lote: i.lote, p_endereco: i.endereco, p_qtd: i.qtd_contada ?? 0, p_descricao: conf.descricao, p_referencia: ref });
        if (error) throw error; if (r === "sem_endereco") semEnd++;
      }
      const agora = new Date().toISOString();
      const { error } = await sb.from("atlas_conf_lotes").update({ status: "confirmada", total_sistema: tot.sis, total_contado: tot.cont, diferenca: tot.dif, observacao: obs.trim() || null, confirmado_por: u.user?.id ?? null, confirmado_por_nome: usuario, confirmado_em: agora, atualizado_em: agora, divergencia_ids: abertas.map((d) => d.id) }).eq("id", conf.id);
      if (error) throw error;
      await logAtlas(usuario, "validacao_lotes", { conferencia: conf.id, sku: conf.sku, almoxarifado: conf.almoxarifado, divergencias: abertas.map((d) => d.id), diferenca: tot.dif }, abertas[0]?.id).catch(() => null);
      baixarPlanilha({ ...conf, confirmado_por_nome: usuario, confirmado_em: agora }, its, `ajuste-inventario-${conf.sku}-${conf.id}.xlsx`);
      toast.success(`${abertas.length} divergência(s) resolvida(s) como “Item Ajustado por Inventário”. WMS atualizado e planilha de ajuste baixada.`, semEnd ? { description: `${semEnd} lote(s) sem endereço ficaram fora do WMS.` } : undefined);
      onResolvida();
    } catch (e: any) { toast.error(e?.message ?? String(e)); setOcupado(false); }
  }

  return (
    <div className="rounded-md border bg-background p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Contagem #{conf.id} · aberta por {conf.criado_por_nome ?? "—"} em {dh(conf.criado_em)}. Conte cada lote no endereço indicado e digite a quantidade (salva sozinho). Lote não encontrado: 0. Corrija o endereço se o lote estiver em outro lugar.</p>
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={cega} onChange={(e) => setCega(e.target.checked)} /><EyeOff className="size-3.5" />Contagem cega</label>
      </div>
      <datalist id={listaId}>{enderecos.map((e) => <option key={e} value={e} />)}</datalist>
      <div className="overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50"><tr><th className={th}>Endereço WMS</th><th className={th}>Lote</th><th className={th}>Validade</th><th className={`${th} text-right`}>Sistema</th><th className={`${th} text-right`}>Contagem física</th><th className={`${th} text-right`}>Diferença</th><th className={th} /></tr></thead>
          <tbody>
            {itQ.isLoading && <tr><td colSpan={7} className="p-4 text-center"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!itQ.isLoading && !itens.length && <tr><td colSpan={7} className="p-4 text-center text-muted-foreground">Nenhum lote com saldo no sistema neste almoxarifado. Adicione abaixo os lotes encontrados no físico.</td></tr>}
            {itens.map((i) => {
              const c = contada(i); const dif = c == null || Number.isNaN(c) ? null : r3(c - i.qtd_sistema);
              return (
                <tr key={i.id} className="border-t">
                  <td className="p-1.5"><div className="relative w-28"><MapPin className="pointer-events-none absolute left-1.5 top-1/2 size-3.5 -translate-y-1/2 text-amber-600" />
                    <input list={listaId} disabled={!podeContar} className="h-8 w-full rounded-md border bg-background pl-6 pr-1 font-mono text-xs uppercase" placeholder="—" value={ends[i.id] ?? i.endereco ?? ""} onChange={(e) => setEnds((s) => ({ ...s, [i.id]: e.target.value }))} onBlur={(e) => { const v = e.target.value.trim().toUpperCase() || null; if (v !== (i.endereco ?? null)) void gravar(i, { endereco: v }); }} /></div></td>
                  <td className="p-1.5 font-mono text-xs">{i.lote || "(sem lote)"} {i.lote_novo && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-800">fora do sistema</span>}</td>
                  <td className="p-1.5 text-xs">{dBR(i.validade)}</td>
                  <td className="p-1.5 text-right tabular-nums">{cega ? "•••" : num(i.qtd_sistema)}</td>
                  <td className="p-1.5 text-right"><div className="inline-flex items-center gap-1">{salvando.has(i.id) && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                    <input inputMode="decimal" disabled={!podeContar} className="h-8 w-24 rounded-md border bg-background px-2 text-right text-sm tabular-nums" placeholder="—" value={vals[i.id] ?? (i.qtd_contada == null ? "" : String(i.qtd_contada).replace(".", ","))} onChange={(e) => mudarQtd(i, e.target.value)} onBlur={(e) => { clearTimeout(timers.current[i.id]); if (vals[i.id] !== undefined) salvarQtd(i, e.target.value); }} /></div></td>
                  <td className={`p-1.5 text-right tabular-nums ${dif == null || cega ? "text-muted-foreground" : dif < 0 ? "text-destructive" : dif > 0 ? "text-emerald-700" : ""}`}>{dif == null || cega ? "—" : `${dif > 0 ? "+" : ""}${num(dif)}`}</td>
                  <td className="p-1.5 text-right">{i.lote_novo && podeContar && <Button size="sm" variant="ghost" onClick={() => removerLote(i)} aria-label="Remover lote"><X className="size-4" /></Button>}</td>
                </tr>
              );
            })}
            {podeContar && (
              <tr className="border-t bg-muted/40">
                <td className="p-1.5"><input list={listaId} className="h-8 w-28 rounded-md border bg-background px-2 font-mono text-xs uppercase" placeholder="Endereço" value={novo.endereco} onChange={(e) => setNovo({ ...novo, endereco: e.target.value })} /></td>
                <td className="p-1.5"><input className="h-8 w-full rounded-md border bg-background px-2 font-mono text-xs" placeholder="Lote fora do sistema" value={novo.lote} onChange={(e) => setNovo({ ...novo, lote: e.target.value })} /></td>
                <td className="p-1.5"><input type="date" className="h-8 rounded-md border bg-background px-2 text-xs" value={novo.validade} onChange={(e) => setNovo({ ...novo, validade: e.target.value })} /></td>
                <td className="p-1.5 text-right text-xs text-muted-foreground">0</td>
                <td className="p-1.5 text-right"><input inputMode="decimal" className="h-8 w-24 rounded-md border bg-background px-2 text-right text-sm" placeholder="Qtd" value={novo.qtd} onChange={(e) => setNovo({ ...novo, qtd: e.target.value })} /></td>
                <td colSpan={2} className="p-1.5 text-right"><Button size="sm" variant="outline" onClick={addLote}><Plus className="size-4" />Adicionar</Button></td>
              </tr>
            )}
          </tbody>
          {!cega && <tfoot><tr className="border-t-2 font-semibold"><td className="p-2" colSpan={3}>Total</td><td className="p-2 text-right tabular-nums">{num(tot.sis)}</td><td className="p-2 text-right tabular-nums">{num(tot.cont)}</td><td className={`p-2 text-right tabular-nums ${tot.dif < 0 ? "text-destructive" : tot.dif > 0 ? "text-emerald-700" : ""}`}>{tot.dif > 0 ? "+" : ""}{num(tot.dif)}</td><td /></tr></tfoot>}
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1 text-sm">
          {tot.faltam ? <span className="text-amber-700">{tot.faltam} lote(s) sem contagem.</span> : !cega && classif && <span className={`inline-block rounded-md border px-3 py-1.5 ${classif.c}`}>{classif.t}</span>}
          {tot.semEnd > 0 && <div className="text-xs text-amber-700">{tot.semEnd} lote(s) com saldo sem endereço: informe para registrar a posição no WMS.</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          {podeContar && <Button size="sm" variant="ghost" onClick={cancelar}>Descartar</Button>}
          <Button size="sm" variant="outline" disabled={!itens.length} onClick={() => baixarPlanilha(conf, atuais(), `validacao-lotes-${conf.id}-previa.xlsx`)}><Download className="size-4" />Prévia da planilha</Button>
          <Button size="sm" disabled={!gestao || !!tot.faltam || !itens.length} title={!gestao ? "Somente Administrador, Gerente ou Coordenador de Controle confirmam o ajuste" : undefined} onClick={() => setConfirmando(true)}><CheckCircle2 className="size-4" />Confirmar e ajustar</Button>
        </div>
      </div>
      {confirmando && (
        <div className="mt-3 space-y-2 rounded-md border border-emerald-300 bg-emerald-50/60 p-3 text-sm dark:bg-emerald-950/20">
          <p>As divergências {divs.map((d) => `#${d.id}`).join(", ")} serão resolvidas como <b>Item Ajustado por Inventário</b>; o WMS passa a ter o físico contado de cada lote no endereço informado e será baixada a planilha Modelo_Inventário (Cont1 por lote) para o ajuste no ERP.</p>
          <Textarea rows={2} placeholder="Observação (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
          <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</Button><Button size="sm" disabled={ocupado} onClick={confirmar}>{ocupado && <Loader2 className="size-4 animate-spin" />}Confirmar ajuste</Button></div>
        </div>
      )}
    </div>
  );
}

function Historico({ confs }: { confs: Conf[] }) {
  const [baixando, setBaixando] = useState<number | null>(null);
  async function baixar(c: Conf) {
    setBaixando(c.id);
    try { const { data, error } = await sb.from("atlas_conf_lotes_itens").select("*").eq("conferencia_id", c.id).order("id"); if (error) throw error; baixarPlanilha(c, ((data ?? []) as any[]).map(numItem), `ajuste-inventario-${c.sku}-${c.id}.xlsx`); }
    catch (e: any) { toast.error(e?.message ?? String(e)); }
    setBaixando(null);
  }
  return (
    <div className="mt-3">
      <div className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">Validações anteriores deste produto</div>
      <table className="w-full text-xs"><tbody>
        {confs.map((c) => <tr key={c.id} className="border-t">
          <td className="p-1.5">#{c.id}</td><td className="p-1.5">{dh(c.confirmado_em)}</td><td className="p-1.5">{(c.divergencia_ids ?? []).map((d) => `#${d}`).join(", ")}</td>
          <td className="p-1.5 text-right tabular-nums">{num(c.total_sistema)} → {num(c.total_contado)} ({Number(c.diferenca) > 0 ? "+" : ""}{num(c.diferenca)})</td>
          <td className="p-1.5">{c.confirmado_por_nome ?? "—"}</td>
          <td className="p-1.5 text-right"><Button size="sm" variant="ghost" className="h-7" disabled={baixando === c.id} onClick={() => baixar(c)}>{baixando === c.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}</Button></td>
        </tr>)}
      </tbody></table>
    </div>
  );
}
