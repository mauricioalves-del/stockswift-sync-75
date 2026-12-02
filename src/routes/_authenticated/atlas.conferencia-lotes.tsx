// Conferência de Lotes · Contagem Cíclica: as divergências abertas de um SKU × almox são conferidas lote a lote
// (contagem física por lote, no padrão do inventário). Confirmar resolve as divergências como
// "Item Ajustado por Inventário" e gera a planilha Modelo_Inventário (Cont1 por lote) para o ajuste no ERP.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { CheckCircle2, Download, EyeOff, Layers, Loader2, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Secao, Th } from "@/components/abast-dash/comum";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { CardKpi, Hero, brl, inputCls, nf, sb } from "@/components/logistica/ui";
import { useRole } from "@/hooks/useRole";
import { supabase } from "@/integrations/supabase/client";
import { CAB_MODELO } from "@/lib/inventario-correcao-lotes";
import { origemDoAlmox } from "@/lib/movimentados-ajuste-fefo";
import { logAtlas, normDiv, resolverDivergencia, type Base, type Div } from "@/lib/atlas-investigacao";

export const Route = createFileRoute("/_authenticated/atlas/conferencia-lotes")({
  validateSearch: (s: Record<string, unknown>): { div?: number } => (Number(s.div) > 0 ? { div: Number(s.div) } : {}),
  component: ConferenciaLotes,
  head: () => ({ meta: [{ title: "Conferência de Lotes — Inventário" }] }),
});

export const HIP_AJUSTADO = "Item_Ajustado_Inventario";
type Conf = { id: number; sku: string; descricao: string | null; almoxarifado: string; origem_estoque: string; divergencia_ids: number[]; divergencia_qtd: number; status: string; total_sistema: number | null; total_contado: number | null; diferenca: number | null; observacao: string | null; criado_por_nome: string | null; criado_em: string; confirmado_por_nome: string | null; confirmado_em: string | null };
type Item = { id: number; conferencia_id: number; lote: string; validade: string | null; qtd_sistema: number; qtd_contada: number | null; lote_novo: boolean };
type Grupo = { k: string; sku: string; almox: string; desc: string; divs: any[]; div: number; valor: number; data: string; conf?: Conf };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (n: number | null | undefined) => nf(n, 3);
const dBR = (s: string | null | undefined) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const almoxRot = (a: string) => a.replace(/^Almox_/, "").replace(/_/g, " ");
const chave = (sku: string, almox: string) => `${sku}|${almox}`;

async function usuarioAtual(): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  const { data: p } = u.user ? await sb.from("profiles").select("nome, email").eq("id", u.user.id).maybeSingle() : { data: null };
  return p?.nome || p?.email || u.user?.email || "Stock Savvy";
}
async function lerTudo(tabela: string, cols: string, f: (q: any) => any) {
  const out: any[] = [];
  for (let de = 0; ; de += 1000) { const { data, error } = await f(sb.from(tabela).select(cols)).range(de, de + 999); if (error) throw error; out.push(...(data ?? [])); if (!data || data.length < 1000) break; }
  return out;
}

/** Planilha Modelo_Inventário: uma linha por lote com o físico conferido em Cont1. */
function baixarPlanilha(confs: { conf: Conf; itens: Item[] }[], nome: string) {
  const linhas = confs.flatMap(({ conf, itens }) => itens.filter((i) => i.qtd_contada != null).sort((a, b) => (a.validade ?? "9999").localeCompare(b.validade ?? "9999") || a.lote.localeCompare(b.lote)).map((i) => [conf.sku, conf.origem_estoque, i.lote, null, Number(i.qtd_contada)]));
  const ws = XLSX.utils.aoa_to_sheet([CAB_MODELO, ...linhas]);
  ws["!cols"] = [{ wch: 14 }, { wch: 18 }, { wch: 24 }, { wch: 10 }, { wch: 10 }];
  const det = XLSX.utils.aoa_to_sheet([["Conferência", "SKU", "Produto", "Almox", "Lote", "Validade", "Sistema", "Contado", "Diferença", "Lote novo", "Confirmado por", "Confirmado em"],
    ...confs.flatMap(({ conf, itens }) => itens.map((i) => [conf.id, conf.sku, conf.descricao ?? "", conf.origem_estoque, i.lote, i.validade ? dBR(i.validade) : "", i.qtd_sistema, i.qtd_contada, r3(Number(i.qtd_contada ?? 0) - i.qtd_sistema), i.lote_novo ? "sim" : "", conf.confirmado_por_nome ?? "", conf.confirmado_em ? dh(conf.confirmado_em) : ""]))]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Modelo_Inventário"); XLSX.utils.book_append_sheet(wb, det, "Conferência");
  XLSX.writeFile(wb, nome);
}

function ConferenciaLotes() {
  const { div: divInicial } = Route.useSearch();
  const qc = useQueryClient();
  const { role, isConsulta } = useRole();
  const gestao = role === "ADMINISTRADOR" || role === "GERENTE" || role === "COORDENADOR_CONTROLE";
  const podeContar = !!role && !isConsulta;
  const [f, setF] = useState({ almox: "todos", busca: "", fechamento: false });
  const [sel, setSel] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["conf-lotes", f.fechamento],
    queryFn: async () => {
      const [divs, confs, prod] = await Promise.all([
        lerTudo("atlas_divergencias", "id, sku, almoxarifado, categoria_produto, data_deteccao, saldo_sistema, saldo_fisico, divergencia_qtd, valor_estimado, status, observacao_origem, hipotese_regras, hipotese_confirmada, origem, lote", (x) => { let y = x.neq("status", "Resolvida"); if (!f.fechamento) y = y.or("origem.is.null,origem.neq.fechamento_inventario"); return y.order("id"); }),
        lerTudo("atlas_conf_lotes", "*", (x) => x.neq("status", "cancelada").order("id", { ascending: false })),
        lerTudo("atlas_produtos", "sku, descricao", (x) => x.order("sku")),
      ]);
      return { divs, confs: confs.map((c: any) => ({ ...c, divergencia_ids: (c.divergencia_ids ?? []).map(Number), divergencia_qtd: Number(c.divergencia_qtd) })) as Conf[], desc: new Map<string, string>(prod.map((p: any) => [p.sku, p.descricao])) };
    },
  });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["conf-lotes"] });

  const rascunhos = useMemo(() => new Map((q.data?.confs ?? []).filter((c) => c.status === "rascunho").map((c) => [chave(c.sku, c.almoxarifado), c])), [q.data]);
  const grupos = useMemo(() => {
    const m = new Map<string, Grupo>();
    for (const d of q.data?.divs ?? []) {
      const k = chave(d.sku, d.almoxarifado);
      const g = m.get(k) ?? { k, sku: d.sku, almox: d.almoxarifado, desc: q.data?.desc.get(d.sku) ?? d.categoria_produto ?? "", divs: [] as any[], div: 0, valor: 0, data: "" };
      g.divs.push(d); g.div = r3(g.div + (Number(d.divergencia_qtd) || 0)); g.valor += Number(d.valor_estimado) || 0;
      const dd = String(d.data_deteccao ?? "").slice(0, 10); if (dd > g.data) g.data = dd;
      m.set(k, g);
    }
    for (const g of m.values()) g.conf = rascunhos.get(g.k);
    return [...m.values()].sort((a, b) => (b.conf ? 1 : 0) - (a.conf ? 1 : 0) || b.data.localeCompare(a.data) || Math.abs(b.valor) - Math.abs(a.valor));
  }, [q.data, rascunhos]);
  const almoxes = useMemo(() => [...new Set(grupos.map((g) => g.almox))].sort(), [grupos]);
  const filtrados = useMemo(() => {
    const b = f.busca.trim().toLowerCase();
    return grupos.filter((g) => (f.almox === "todos" || g.almox === f.almox) && (!b || g.sku.toLowerCase().includes(b) || g.desc.toLowerCase().includes(b) || g.divs.some((d) => String(d.id) === b)));
  }, [grupos, f]);

  // ?div=ID abre direto o SKU × almox daquela divergência
  const abriuInicial = useRef(false);
  useEffect(() => {
    if (abriuInicial.current || !divInicial || !q.data) return;
    abriuInicial.current = true;
    const g = grupos.find((x) => x.divs.some((d) => Number(d.id) === divInicial));
    if (g) void abrir(g); else toast.info(`Divergência #${divInicial} não está aberta na fila de conferência.`);
  }, [divInicial, q.data, grupos]);

  async function abrir(g: Grupo) {
    if (g.conf) { setSel(g.k); return; }
    if (!podeContar) { toast.error("Seu perfil é somente consulta."); return; }
    setAbrindo(g.k);
    try {
      const origem = origemDoAlmox(g.almox);
      const est = await lerTudo("estoque_sistemico", "lote, quantidade, data_validade, descricao", (x) => x.eq("id_produto", g.sku).eq("origem", origem).neq("quantidade", 0).order("id"));
      const lotes = new Map<string, { lote: string; validade: string | null; qtd: number }>();
      for (const e of est) { const k = String(e.lote ?? "").trim(); const l = lotes.get(k) ?? { lote: k, validade: e.data_validade ?? null, qtd: 0 }; l.qtd = r3(l.qtd + (Number(e.quantidade) || 0)); if (e.data_validade && (!l.validade || e.data_validade < l.validade)) l.validade = e.data_validade; lotes.set(k, l); }
      for (const d of g.divs) { const k = String(d.lote ?? "").trim(); if (k && !lotes.has(k)) lotes.set(k, { lote: k, validade: null, qtd: 0 }); }
      const { data: c, error } = await sb.from("atlas_conf_lotes").insert({ sku: g.sku, descricao: g.desc || est[0]?.descricao || null, almoxarifado: g.almox, origem_estoque: origem, divergencia_ids: g.divs.map((d) => d.id), divergencia_qtd: g.div, criado_por_nome: await usuarioAtual() }).select("*").single();
      if (error) throw error;
      if (lotes.size) { const { error: e2 } = await sb.from("atlas_conf_lotes_itens").insert([...lotes.values()].map((l) => ({ conferencia_id: c.id, lote: l.lote, validade: l.validade ? String(l.validade).slice(0, 10) : null, qtd_sistema: l.qtd }))); if (e2) throw e2; }
      await recarregar(); setSel(g.k);
      toast.success(`Conferência #${c.id} aberta · ${lotes.size} lote(s) no sistema.`);
    } catch (e: any) { toast.error(e?.message ?? String(e)); }
    setAbrindo(null);
  }

  const confirmadas = (q.data?.confs ?? []).filter((c) => c.status === "confirmada");
  const ult30 = confirmadas.filter((c) => c.confirmado_em && Date.now() - new Date(c.confirmado_em).getTime() < 30 * 864e5);
  const grupoSel = sel ? grupos.find((g) => g.k === sel) : undefined;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Hero titulo="Conferência de Lotes" sub="Contagem cíclica lote a lote das divergências abertas, no padrão do inventário. Confirmar resolve as divergências como “Item Ajustado por Inventário” e gera a planilha de ajuste (Cont1 por lote).">
        <Layers className="size-6 text-amber-300" />
      </Hero>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CardKpi t="Na fila" v={nf(grupos.length)} sub={`${nf(q.data?.divs.length ?? 0)} divergência(s) abertas · SKU × almox`} borda="border-l-amber-500" />
        <CardKpi t="Em conferência" v={nf(rascunhos.size)} sub="contagem iniciada, aguardando confirmação" borda="border-l-sky-500" />
        <CardKpi t="Valor na fila" v={brl(grupos.reduce((s, g) => s + g.valor, 0))} sub="valor estimado das divergências" borda="border-l-red-500" />
        <CardKpi t="Ajustadas (30 dias)" v={nf(ult30.length)} sub={`${nf(ult30.reduce((s, c) => s + (c.divergencia_ids?.length ?? 0), 0))} divergência(s) resolvidas`} borda="border-l-emerald-500" />
      </div>

      {grupoSel?.conf && <Conferencia key={grupoSel.conf.id} g={grupoSel} conf={grupoSel.conf} gestao={gestao} podeContar={podeContar} onFechar={() => setSel(null)} onMudou={recarregar} />}

      <Secao letra="A" titulo="Fila de conferência" acao={<label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={f.fechamento} onChange={(e) => setF({ ...f, fechamento: e.target.checked })} />incluir divergências do fechamento de inventário</label>}>
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div className="relative min-w-[240px] flex-1"><Search className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input className={`${inputCls} mt-0 pl-8`} placeholder="Buscar SKU, produto ou nº da divergência" value={f.busca} onChange={(e) => setF({ ...f, busca: e.target.value })} /></div>
          <select className={`${inputCls} mt-0 w-auto`} value={f.almox} onChange={(e) => setF({ ...f, almox: e.target.value })}><option value="todos">Todos os almoxarifados</option>{almoxes.map((a) => <option key={a} value={a}>{almoxRot(a)}</option>)}</select>
          <span className="text-xs text-muted-foreground">{nf(filtrados.length)} de {nf(grupos.length)}</span>
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10"><tr><Th c="SKU" /><Th c="Produto" /><Th c="Almox" /><Th c="Divergências" /><Th c="Detecção" /><Th c="Diverg. (un)" d /><Th c="Valor" d /><Th c="" /></tr></thead>
            <tbody>
              {q.isLoading && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
              {q.error && <tr><td colSpan={8} className="p-4 text-center text-destructive">Falha ao carregar: {(q.error as Error).message}</td></tr>}
              {!q.isLoading && !filtrados.length && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">Nenhuma divergência aberta para conferir.</td></tr>}
              {filtrados.map((g) => (
                <tr key={g.k} className={`border-t ${sel === g.k ? "bg-amber-50 dark:bg-amber-950/20" : ""}`}>
                  <td className="p-2 font-mono text-xs">{g.sku}</td>
                  <td className="max-w-[320px] truncate p-2">{g.desc}</td>
                  <td className="p-2 text-xs">{almoxRot(g.almox)}</td>
                  <td className="p-2 text-xs">{g.divs.map((d) => `#${d.id}`).join(", ")}</td>
                  <td className="p-2 text-xs">{dBR(g.data)}</td>
                  <td className={`p-2 text-right tabular-nums ${g.div < 0 ? "text-destructive" : "text-emerald-700"}`}>{g.div > 0 ? "+" : ""}{num(g.div)}</td>
                  <td className="p-2 text-right tabular-nums">{brl(g.valor)}</td>
                  <td className="p-2 text-right">
                    <Button size="sm" variant={g.conf ? "default" : "outline"} disabled={abrindo === g.k || (!g.conf && !podeContar)} onClick={() => abrir(g)}>
                      {abrindo === g.k && <Loader2 className="size-4 animate-spin" />}{g.conf ? "Continuar conferência" : "Conferir lotes"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Secao>

      <Historico confs={confirmadas} />
    </div>
  );
}

function Conferencia({ g, conf, gestao, podeContar, onFechar, onMudou }: { g: Grupo; conf: Conf; gestao: boolean; podeContar: boolean; onFechar: () => void; onMudou: () => void }) {
  const qc = useQueryClient();
  const itQ = useQuery({ queryKey: ["conf-lotes-itens", conf.id], queryFn: async () => ((await lerTudo("atlas_conf_lotes_itens", "*", (x) => x.eq("conferencia_id", conf.id).order("id"))) as any[]).map((i) => ({ ...i, qtd_sistema: Number(i.qtd_sistema), qtd_contada: i.qtd_contada == null ? null : Number(i.qtd_contada) })) as Item[] });
  const [vals, setVals] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState<Set<number>>(new Set());
  const [cega, setCega] = useState(false);
  const [novo, setNovo] = useState({ lote: "", validade: "", qtd: "" });
  const [confirmar, setConfirmar] = useState(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const itens = useMemo(() => [...(itQ.data ?? [])].sort((a, b) => Number(a.lote_novo) - Number(b.lote_novo) || (a.validade ?? "9999").localeCompare(b.validade ?? "9999") || a.lote.localeCompare(b.lote)), [itQ.data]);
  const contada = (i: Item): number | null => { const v = vals[i.id]; if (v === undefined) return i.qtd_contada; const t = v.trim().replace(",", "."); return t === "" ? null : Number(t); };
  const tot = useMemo(() => {
    const sis = r3(itens.reduce((s, i) => s + i.qtd_sistema, 0));
    const cont = r3(itens.reduce((s, i) => s + (contada(i) ?? 0), 0));
    const faltam = itens.filter((i) => contada(i) == null || Number.isNaN(contada(i))).length;
    const difLotes = itens.filter((i) => { const c = contada(i); return c != null && r3(c - i.qtd_sistema) !== 0; }).length;
    return { sis, cont, dif: r3(cont - sis), faltam, difLotes };
  }, [itens, vals]);
  const classif = tot.faltam ? null
    : tot.dif === 0 && tot.difLotes === 0 ? { t: "Sem diferença: físico igual ao sistema em todos os lotes", c: "border-slate-300 bg-slate-50 text-slate-700 dark:bg-slate-900/40 dark:text-slate-200" }
    : tot.dif === 0 ? { t: "Correção de lote: o total bate, a diferença está na distribuição entre lotes", c: "border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/30 dark:text-sky-200" }
    : tot.dif === r3(g.div) ? { t: `Confirma a divergência apontada (${num(g.div)} un)`, c: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" }
    : { t: `Diferente do apontado: conferência ${tot.dif > 0 ? "+" : ""}${num(tot.dif)} un × divergência ${num(g.div)} un`, c: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" };

  function mudar(i: Item, v: string) {
    setVals((s) => ({ ...s, [i.id]: v }));
    clearTimeout(timers.current[i.id]);
    timers.current[i.id] = setTimeout(() => salvar(i, v), 700);
  }
  async function salvar(i: Item, v: string) {
    const t = v.trim().replace(",", "."); const q = t === "" ? null : Number(t);
    if (q != null && (Number.isNaN(q) || q < 0)) { toast.error(`Lote ${i.lote || "(sem lote)"}: quantidade inválida.`); return; }
    setSalvando((s) => new Set(s).add(i.id));
    const { error } = await sb.from("atlas_conf_lotes_itens").update({ qtd_contada: q, atualizado_em: new Date().toISOString() }).eq("id", i.id);
    setSalvando((s) => { const n = new Set(s); n.delete(i.id); return n; });
    if (error) toast.error(error.message); else qc.setQueryData(["conf-lotes-itens", conf.id], (old: Item[] | undefined) => (old ?? []).map((x) => (x.id === i.id ? { ...x, qtd_contada: q } : x)));
  }
  async function addLote() {
    const lote = novo.lote.trim(); const q = Number(novo.qtd.replace(",", "."));
    if (!lote) { toast.error("Informe o lote encontrado."); return; }
    if (itens.some((i) => i.lote.toLowerCase() === lote.toLowerCase())) { toast.error("Este lote já está na conferência."); return; }
    if (novo.qtd.trim() === "" || Number.isNaN(q) || q < 0) { toast.error("Informe a quantidade contada."); return; }
    const { error } = await sb.from("atlas_conf_lotes_itens").insert({ conferencia_id: conf.id, lote, validade: novo.validade || null, qtd_sistema: 0, qtd_contada: q, lote_novo: true });
    if (error) { toast.error(error.message); return; }
    setNovo({ lote: "", validade: "", qtd: "" }); qc.invalidateQueries({ queryKey: ["conf-lotes-itens", conf.id] });
  }
  async function removerLote(i: Item) {
    const { error } = await sb.from("atlas_conf_lotes_itens").delete().eq("id", i.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["conf-lotes-itens", conf.id] });
  }
  async function cancelar() {
    if (!confirm(`Cancelar a conferência #${conf.id}? As contagens digitadas serão descartadas e as divergências continuam abertas.`)) return;
    const { error } = await sb.from("atlas_conf_lotes").update({ status: "cancelada", atualizado_em: new Date().toISOString() }).eq("id", conf.id);
    if (error) toast.error(error.message); else { onFechar(); onMudou(); }
  }

  return (
    <Secao letra="B" titulo={`Conferência #${conf.id} · ${g.sku} · ${almoxRot(g.almox)}`} acao={<Button size="sm" variant="ghost" onClick={onFechar}><X className="size-4" />Fechar</Button>}>
      <div className="mb-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><div className="text-xs text-muted-foreground">Produto</div>{g.desc || conf.descricao || "—"}</div>
        <div><div className="text-xs text-muted-foreground">Divergências</div>{g.divs.map((d) => `#${d.id} (${num(Number(d.divergencia_qtd))})`).join(", ")}</div>
        <div><div className="text-xs text-muted-foreground">Divergência apontada</div><span className={g.div < 0 ? "text-destructive" : "text-emerald-700"}>{g.div > 0 ? "+" : ""}{num(g.div)} un</span> · {brl(g.valor)}</div>
        <div><div className="text-xs text-muted-foreground">Aberta por</div>{conf.criado_por_nome ?? "—"} · {dh(conf.criado_em)}</div>
      </div>
      {g.divs.some((d) => d.observacao_origem) && <div className="mb-3 rounded-md bg-muted px-3 py-2 text-xs"><span className="font-medium">Obs. da contagem:</span> {g.divs.map((d) => d.observacao_origem).filter(Boolean).join(" · ")}</div>}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Conte o físico de cada lote e digite a quantidade (salva sozinho). Lote no sistema que não foi encontrado: digite 0.</p>
        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={cega} onChange={(e) => setCega(e.target.checked)} /><EyeOff className="size-3.5" />Contagem cega (ocultar saldo do sistema)</label>
      </div>
      <div className="overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead><tr><Th c="Lote" /><Th c="Validade" /><Th c="Sistema" d /><Th c="Contagem física" d /><Th c="Diferença" d /><Th c="" /></tr></thead>
          <tbody>
            {itQ.isLoading && <tr><td colSpan={6} className="p-4 text-center"><Loader2 className="mx-auto size-5 animate-spin" /></td></tr>}
            {!itQ.isLoading && !itens.length && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Nenhum lote com saldo no sistema para este almoxarifado. Adicione abaixo os lotes encontrados no físico.</td></tr>}
            {itens.map((i) => {
              const c = contada(i); const dif = c == null || Number.isNaN(c) ? null : r3(c - i.qtd_sistema);
              return (
                <tr key={i.id} className="border-t">
                  <td className="p-2 font-mono text-xs">{i.lote || "(sem lote)"} {i.lote_novo && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-800">fora do sistema</span>}</td>
                  <td className="p-2 text-xs">{dBR(i.validade)}</td>
                  <td className="p-2 text-right tabular-nums">{cega ? "•••" : num(i.qtd_sistema)}</td>
                  <td className="p-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      {salvando.has(i.id) && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                      <input inputMode="decimal" disabled={!podeContar} className="h-8 w-28 rounded-md border bg-background px-2 text-right text-sm tabular-nums" placeholder="—" value={vals[i.id] ?? (i.qtd_contada == null ? "" : String(i.qtd_contada).replace(".", ","))} onChange={(e) => mudar(i, e.target.value)} onBlur={(e) => { clearTimeout(timers.current[i.id]); if (vals[i.id] !== undefined) void salvar(i, e.target.value); }} />
                    </div>
                  </td>
                  <td className={`p-2 text-right tabular-nums ${dif == null || cega ? "text-muted-foreground" : dif < 0 ? "text-destructive" : dif > 0 ? "text-emerald-700" : ""}`}>{dif == null || cega ? "—" : `${dif > 0 ? "+" : ""}${num(dif)}`}</td>
                  <td className="p-2 text-right">{i.lote_novo && podeContar && <Button size="sm" variant="ghost" onClick={() => removerLote(i)} aria-label="Remover lote"><X className="size-4" /></Button>}</td>
                </tr>
              );
            })}
            {podeContar && (
              <tr className="border-t bg-muted/40">
                <td className="p-2"><input className="h-8 w-full rounded-md border bg-background px-2 font-mono text-xs" placeholder="Lote encontrado fora do sistema" value={novo.lote} onChange={(e) => setNovo({ ...novo, lote: e.target.value })} /></td>
                <td className="p-2"><input type="date" className="h-8 rounded-md border bg-background px-2 text-xs" value={novo.validade} onChange={(e) => setNovo({ ...novo, validade: e.target.value })} /></td>
                <td className="p-2 text-right text-xs text-muted-foreground">0</td>
                <td className="p-2 text-right"><input inputMode="decimal" className="h-8 w-28 rounded-md border bg-background px-2 text-right text-sm" placeholder="Qtd" value={novo.qtd} onChange={(e) => setNovo({ ...novo, qtd: e.target.value })} /></td>
                <td colSpan={2} className="p-2 text-right"><Button size="sm" variant="outline" onClick={addLote}><Plus className="size-4" />Adicionar lote</Button></td>
              </tr>
            )}
          </tbody>
          {!cega && <tfoot><tr className="border-t-2 font-semibold"><td className="p-2" colSpan={2}>Total</td><td className="p-2 text-right tabular-nums">{num(tot.sis)}</td><td className="p-2 text-right tabular-nums">{num(tot.cont)}</td><td className={`p-2 text-right tabular-nums ${tot.dif < 0 ? "text-destructive" : tot.dif > 0 ? "text-emerald-700" : ""}`}>{tot.dif > 0 ? "+" : ""}{num(tot.dif)}</td><td /></tr></tfoot>}
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          {tot.faltam ? <span className="text-amber-700">{tot.faltam} lote(s) sem contagem.</span>
            : !cega && classif && <span className={`inline-block rounded-md border px-3 py-1.5 ${classif.c}`}>{classif.t}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {podeContar && <Button variant="ghost" onClick={cancelar}>Cancelar conferência</Button>}
          <Button variant="outline" disabled={!itens.length} onClick={() => baixarPlanilha([{ conf, itens: itens.map((i) => ({ ...i, qtd_contada: contada(i) })) }], `conferencia-lotes-${conf.id}-previa.xlsx`)}><Download className="size-4" />Prévia da planilha</Button>
          <Button disabled={!gestao || !!tot.faltam || !itens.length} title={!gestao ? "Somente Administrador, Gerente ou Coordenador de Controle confirmam o ajuste" : undefined} onClick={() => setConfirmar(true)}><CheckCircle2 className="size-4" />Confirmar e ajustar</Button>
        </div>
      </div>
      {confirmar && <ConfirmarDialog g={g} conf={conf} itens={itens.map((i) => ({ ...i, qtd_contada: contada(i) }))} tot={tot} classif={classif?.t ?? ""} onClose={() => setConfirmar(false)} onOk={() => { setConfirmar(false); onFechar(); onMudou(); qc.invalidateQueries({ queryKey: ["atlas-divergencias"] }); }} />}
    </Secao>
  );
}

function ConfirmarDialog({ g, conf, itens, tot, classif, onClose, onOk }: { g: Grupo; conf: Conf; itens: Item[]; tot: { sis: number; cont: number; dif: number }; classif: string; onClose: () => void; onOk: () => void }) {
  const [obs, setObs] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const difLotes = itens.filter((i) => r3(Number(i.qtd_contada ?? 0) - i.qtd_sistema) !== 0);
  async function ok() {
    setOcupado(true);
    try {
      const usuario = await usuarioAtual();
      const { data: u } = await supabase.auth.getUser();
      // revalida: nenhuma divergência pode ter sido resolvida por outro caminho no meio da conferência
      const { data: atuais, error: e0 } = await sb.from("atlas_divergencias").select("id, sku, almoxarifado, categoria_produto, data_deteccao, saldo_sistema, divergencia_qtd, valor_estimado, status, observacao_origem, hipotese_regras, hipotese_confirmada, origem").in("id", g.divs.map((d) => d.id));
      if (e0) throw e0;
      const abertas: Div[] = ((atuais ?? []) as any[]).filter((d) => d.status !== "Resolvida").map(normDiv);
      const detalhe = difLotes.length ? difLotes.map((i) => `${i.lote || "(sem lote)"}: ${num(i.qtd_sistema)} → ${num(i.qtd_contada)}`).join("; ") : "todos os lotes conferem com o sistema";
      const solucao = `Conferência de Lotes #${conf.id}: ${itens.length} lote(s) contado(s), sistema ${num(tot.sis)} × físico ${num(tot.cont)} (${tot.dif > 0 ? "+" : ""}${num(tot.dif)}). Ajuste por inventário (Cont1 por lote) — ${detalhe}.${obs.trim() ? ` Obs.: ${obs.trim()}` : ""}`;
      const base = { pesos: new Map(), resolvidas: [] } as unknown as Base; // não mexe no peso das hipóteses do motor: é um ajuste, não uma causa
      const tempo = Math.max(1, Math.round((Date.now() - new Date(conf.criado_em).getTime()) / 60000));
      for (const d of abertas) await resolverDivergencia(base, d, HIP_AJUSTADO, solucao, usuario, tempo, usuario, { saldo_fisico: d.saldo_sistema != null ? r3(Number(d.saldo_sistema) + tot.dif) : undefined });
      const agora = new Date().toISOString();
      const { error } = await sb.from("atlas_conf_lotes").update({ status: "confirmada", total_sistema: tot.sis, total_contado: tot.cont, diferenca: tot.dif, observacao: obs.trim() || null, confirmado_por: u.user?.id ?? null, confirmado_por_nome: usuario, confirmado_em: agora, atualizado_em: agora, divergencia_ids: abertas.map((d) => d.id) }).eq("id", conf.id);
      if (error) throw error;
      await logAtlas(usuario, "conferencia_lotes", { conferencia: conf.id, sku: g.sku, almoxarifado: g.almox, divergencias: abertas.map((d) => d.id), diferenca: tot.dif }, conf.id).catch(() => null);
      baixarPlanilha([{ conf: { ...conf, confirmado_por_nome: usuario, confirmado_em: agora }, itens }], `ajuste-inventario-${g.sku}-${conf.id}.xlsx`);
      toast.success(`${abertas.length} divergência(s) resolvida(s) como “Item Ajustado por Inventário”. Planilha de ajuste baixada.`);
      onOk();
    } catch (e: any) { toast.error(e?.message ?? String(e)); setOcupado(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>Confirmar ajuste · {g.sku}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <p>As divergências {g.divs.map((d) => `#${d.id}`).join(", ")} serão resolvidas como <b>Item Ajustado por Inventário</b>, e será baixada a planilha Modelo_Inventário com o físico de cada lote (Cont1) para o ajuste no ERP.</p>
          <div className="grid grid-cols-3 gap-2 rounded-md bg-muted p-2 text-center"><div><div className="text-xs text-muted-foreground">Sistema</div><b>{num(tot.sis)}</b></div><div><div className="text-xs text-muted-foreground">Físico</div><b>{num(tot.cont)}</b></div><div><div className="text-xs text-muted-foreground">Diferença</div><b className={tot.dif < 0 ? "text-destructive" : ""}>{tot.dif > 0 ? "+" : ""}{num(tot.dif)}</b></div></div>
          {classif && <p className="text-xs text-muted-foreground">{classif}</p>}
          {difLotes.length > 0 && <ul className="max-h-40 list-disc overflow-auto pl-5 text-xs">{difLotes.map((i) => <li key={i.id}><span className="font-mono">{i.lote || "(sem lote)"}</span>: {num(i.qtd_sistema)} → <b>{num(i.qtd_contada)}</b></li>)}</ul>}
          <Textarea placeholder="Observação (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
        </div>
        <DialogFooter><Button variant="ghost" disabled={ocupado} onClick={onClose}>Voltar</Button><Button disabled={ocupado} onClick={ok}>{ocupado && <Loader2 className="size-4 animate-spin" />}Confirmar ajuste</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Historico({ confs }: { confs: Conf[] }) {
  const [busca, setBusca] = useState("");
  const [baixando, setBaixando] = useState<string | null>(null);
  const lista = useMemo(() => { const b = busca.trim().toLowerCase(); return confs.filter((c) => !b || c.sku.toLowerCase().includes(b) || (c.descricao ?? "").toLowerCase().includes(b) || String(c.id) === b).slice(0, 300); }, [confs, busca]);
  async function baixar(cs: Conf[], nome: string, k: string) {
    setBaixando(k);
    try {
      const itens = await lerTudo("atlas_conf_lotes_itens", "*", (x) => x.in("conferencia_id", cs.map((c) => c.id)).order("id"));
      baixarPlanilha(cs.map((conf) => ({ conf, itens: itens.filter((i: any) => Number(i.conferencia_id) === conf.id).map((i: any) => ({ ...i, qtd_sistema: Number(i.qtd_sistema), qtd_contada: i.qtd_contada == null ? null : Number(i.qtd_contada) })) })), nome);
    } catch (e: any) { toast.error(e?.message ?? String(e)); }
    setBaixando(null);
  }
  return (
    <Secao letra="C" titulo="Conferências confirmadas" acao={<Button size="sm" variant="outline" disabled={!lista.length || !!baixando} onClick={() => baixar(lista, `ajuste-inventario-conferencias-${new Date().toISOString().slice(0, 10)}.xlsx`, "todas")}>{baixando === "todas" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}Planilha consolidada ({lista.length})</Button>}>
      <input className={`${inputCls} mb-3 mt-0 max-w-sm`} placeholder="Buscar SKU, produto ou nº da conferência" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="max-h-[45vh] overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="sticky top-0"><tr><Th c="#" /><Th c="Confirmada em" /><Th c="SKU" /><Th c="Produto" /><Th c="Almox" /><Th c="Divergências" /><Th c="Sistema" d /><Th c="Físico" d /><Th c="Ajuste" d /><Th c="Por" /><Th c="" /></tr></thead>
          <tbody>
            {!lista.length && <tr><td colSpan={11} className="p-6 text-center text-muted-foreground">Nenhuma conferência confirmada ainda.</td></tr>}
            {lista.map((c) => (
              <tr key={c.id} className="border-t">
                <td className="p-2 text-xs">{c.id}</td><td className="p-2 text-xs">{dh(c.confirmado_em)}</td><td className="p-2 font-mono text-xs">{c.sku}</td>
                <td className="max-w-[260px] truncate p-2">{c.descricao ?? ""}</td><td className="p-2 text-xs">{almoxRot(c.almoxarifado)}</td>
                <td className="p-2 text-xs">{(c.divergencia_ids ?? []).map((d) => `#${d}`).join(", ")}</td>
                <td className="p-2 text-right tabular-nums">{num(c.total_sistema)}</td><td className="p-2 text-right tabular-nums">{num(c.total_contado)}</td>
                <td className={`p-2 text-right tabular-nums ${Number(c.diferenca) < 0 ? "text-destructive" : Number(c.diferenca) > 0 ? "text-emerald-700" : ""}`}>{Number(c.diferenca) > 0 ? "+" : ""}{num(c.diferenca)}</td>
                <td className="p-2 text-xs">{c.confirmado_por_nome ?? "—"}</td>
                <td className="p-2 text-right"><Button size="sm" variant="ghost" disabled={!!baixando} onClick={() => baixar([c], `ajuste-inventario-${c.sku}-${c.id}.xlsx`, String(c.id))}>{baixando === String(c.id) ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Secao>
  );
}
