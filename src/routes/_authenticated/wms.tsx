// WMS · Endereçamento: mapa de endereços (rua × nível), saldo por endereço, movimentação com rastreabilidade,
// cadastro de endereços e padronização dos locais digitados nas contagens de inventário.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Layers, MapPin, Plus, RefreshCw, Search, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Secao } from "@/components/abast-dash/comum";
import { Button } from "@/components/ui/button";
import { CardKpi, Hero, inputCls, nf, sb } from "@/components/logistica/ui";
import { useRole } from "@/hooks/useRole";
import { ConferenciaEnderecos } from "@/components/wms/ConferenciaEnderecos";

export const Route = createFileRoute("/_authenticated/wms")({ component: Wms, head: () => ({ meta: [{ title: "Endereçamento WMS — Suprimentos" }] }) });

type Endereco = { id: string; almoxarifado: string; codigo: string; tipo: string; rua: string | null; nivel: string | null; descricao: string | null; ativo: boolean };
type Saldo = { id: string; endereco_id: string; codigo_produto: string; lote: string; descricao: string | null; unidade: string | null; quantidade: number; atualizado_em: string };
type Mov = { id: number; tipo: string; almoxarifado: string; codigo_produto: string; lote: string; descricao: string | null; quantidade: number; origem_id: string | null; destino_id: string | null; referencia: string | null; observacao: string | null; usuario_nome: string | null; criado_em: string };

const TIPOS_END: Record<string, string> = { estante: "Estante / prateleira", porta_palete: "Porta-palete", camara_fria: "Câmara fria", area: "Área / ilha", recebimento: "Recebimento", expedicao: "Expedição", quarentena: "Quarentena", outro: "Outro" };
const TIPOS_MOV: Record<string, { rot: string; cor: string; origem: boolean; destino: boolean }> = {
  ENTRADA: { rot: "Armazenagem (entrada)", cor: "bg-emerald-100 text-emerald-800", origem: false, destino: true },
  TRANSFERENCIA: { rot: "Transferência entre endereços", cor: "bg-sky-100 text-sky-800", origem: true, destino: true },
  SAIDA: { rot: "Saída / separação", cor: "bg-amber-100 text-amber-800", origem: true, destino: false },
  AJUSTE: { rot: "Ajuste (+/−)", cor: "bg-violet-100 text-violet-800", origem: false, destino: true },
  INVENTARIO: { rot: "Carga do inventário", cor: "bg-slate-200 text-slate-700", origem: false, destino: true },
};
const dh = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const ALMOX_ROT = (a: string) => a.replace(/^Alm(ox)?_/, "").replace(/_/g, " ");

function Wms() {
  const qc = useQueryClient();
  const { isAdmin, role, isConsulta } = useRole();
  const gestao = isAdmin || role === "GERENTE" || role === "COORDENADOR_CONTROLE";
  const [almox, setAlmox] = useState("Alm_SP_Fabrica");
  const q = useQuery({
    queryKey: ["wms", almox],
    queryFn: async () => {
      const [e, s, m, dp, inv, mp] = await Promise.all([
        sb.from("wms_enderecos").select("*").order("codigo"),
        sb.from("wms_saldos").select("*").limit(20000),
        sb.from("wms_movimentos").select("*").eq("almoxarifado", almox).order("criado_em", { ascending: false }).limit(800),
        sb.from("wms_de_para").select("*").order("texto"),
        sb.from("inv_inventarios").select("id, numero, titulo, almoxarifado, status, finalizado_em").order("numero", { ascending: false }),
        sb.from("wms_lotes_multiposicao").select("almoxarifado, codigo_produto, lote, marcado_por, marcado_em"),
      ]);
      for (const r of [e, s, m, dp, inv]) if (r.error) throw r.error;
      const invAlmox = (inv.data as any[]).filter((x) => x.almoxarifado === almox);
      const ult = invAlmox[0];
      const itens = ult ? ((await sb.from("inv_itens").select("codigo_produto, descricao, unidade, lote").eq("inventario_id", ult.id).limit(5000)).data ?? []) as any[] : [];
      const multi = new Set<string>(((mp.error ? [] : mp.data) as any[]).map((x) => `${x.almoxarifado}|${x.codigo_produto}|${x.lote ?? ""}`));
      return { multi, end: e.data as Endereco[], saldos: (s.data as any[]).map((x) => ({ ...x, quantidade: +x.quantidade })) as Saldo[], movs: (m.data as any[]).map((x) => ({ ...x, quantidade: +x.quantidade })) as Mov[], dp: dp.data as any[], inv: inv.data as any[], itens };
    },
  });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["wms"] });

  const almoxes = useMemo(() => [...new Set([...(q.data?.end ?? []).map((e) => e.almoxarifado), ...(q.data?.inv ?? []).map((i) => i.almoxarifado), almox])].sort(), [q.data, almox]);
  const ends = useMemo(() => (q.data?.end ?? []).filter((e) => e.almoxarifado === almox), [q.data, almox]);
  const endPorId = useMemo(() => new Map((q.data?.end ?? []).map((e) => [e.id, e])), [q.data]);
  const saldos = useMemo(() => (q.data?.saldos ?? []).filter((s) => endPorId.get(s.endereco_id)?.almoxarifado === almox), [q.data, endPorId, almox]);
  const porEnd = useMemo(() => { const m = new Map<string, Saldo[]>(); for (const s of saldos) m.set(s.endereco_id, [...(m.get(s.endereco_id) ?? []), s]); return m; }, [saldos]);
  const pendentes = (q.data?.dp ?? []).filter((d) => d.almoxarifado === almox && !d.endereco_id && !d.ignorar);

  const k = useMemo(() => {
    const ativos = ends.filter((e) => e.ativo); const ocup = ativos.filter((e) => porEnd.has(e.id)).length;
    const seteDias = Date.now() - 7 * 86400000;
    return { ativos: ativos.length, ocup, pct: ativos.length ? ocup / ativos.length : 0, skus: new Set(saldos.map((s) => s.codigo_produto)).size, lotes: saldos.length,
      movs7: (q.data?.movs ?? []).filter((m) => m.tipo !== "INVENTARIO" && Date.parse(m.criado_em) >= seteDias).length };
  }, [ends, porEnd, saldos, q.data]);

  const [sel, setSel] = useState<string | null>(null);
  const [aba, setAba] = useState<"mapa" | "onde" | "conferencia" | "movimentar" | "historico" | "padronizar" | "cadastro">("mapa");
  const abas = ([["mapa", "Mapa", 0], ["onde", "Onde está?", 0], ["conferencia", "Conferência", 0], ...(!isConsulta ? [["movimentar", "Movimentar", 0]] : []), ["historico", "Rastreabilidade", 0],
    ...(gestao ? [["padronizar", "Padronizar locais", pendentes.length], ["cadastro", "Cadastro de endereços", 0]] : [])] as [typeof aba, string, number][]);
  const [mov, setMov] = useState<{ tipo: string; sku: string; lote: string; qtd: string; origem: string; destino: string; ref: string; obs: string }>({ tipo: "TRANSFERENCIA", sku: "", lote: "", qtd: "", origem: "", destino: "", ref: "", obs: "" });

  async function sincronizar() {
    const r = await sb.rpc("wms_sincronizar_locais"); if (r.error) return toast.error(r.error.message);
    toast.success(`Locais sincronizados: ${r.data.enderecos_criados} endereço(s) novo(s), ${r.data.pendentes} texto(s) a padronizar.`); recarregar();
  }

  return (
    <div className="space-y-4 p-4">
      <Hero titulo="Endereçamento WMS" sub="Onde cada SKU e lote está: endereço (rua × nível), saldo por endereço e rastreabilidade de cada movimento.">
        <select className="h-8 rounded-md border border-slate-600 bg-slate-800 px-2 text-xs text-white" value={almox} onChange={(e) => { setAlmox(e.target.value); setSel(null); }}>{almoxes.map((a) => <option key={a} value={a}>{ALMOX_ROT(a)}</option>)}</select>
        {gestao && <button type="button" onClick={sincronizar} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold text-white hover:bg-slate-800"><RefreshCw className="size-3.5" />Sincronizar locais do inventário</button>}
        <span className="flex h-8 items-center rounded-md border border-emerald-700 bg-emerald-900/40 px-3 text-[11px] font-semibold text-emerald-100" title="Cada lote fica na última posição registrada: contagem ou endereço informado na contagem de inventário (cíclica ou geral), conferência de movimentados, validação de lotes ou movimentação do WMS. Não há carga manual.">Atualização automática pela última posição</span>
      </Hero>

      {q.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Carregando…</p> : q.error ? <p className="p-6 text-center text-sm text-red-700">{String((q.error as any).message ?? q.error)}</p> : <>
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
          <CardKpi t="Endereços ativos" v={nf(k.ativos)} sub={ALMOX_ROT(almox)} borda="border-l-slate-900" />
          <CardKpi t="Ocupação" v={`${Math.round(k.pct * 100)}%`} sub={`${k.ocup} de ${k.ativos} com saldo`} borda="border-l-emerald-600" />
          <CardKpi t="SKUs endereçados" v={nf(k.skus)} sub={`${nf(k.lotes)} posição(ões) SKU+lote`} borda="border-l-sky-600" />
          <CardKpi t="Locais a padronizar" v={nf(pendentes.length)} sub="texto livre da contagem sem endereço" borda={pendentes.length ? "border-l-amber-500" : "border-l-slate-300"} tom={pendentes.length ? "text-amber-700" : ""} />
          <CardKpi t="Movimentos (7 dias)" v={nf(k.movs7)} sub="armazenagem, transferência, saída, ajuste" borda="border-l-violet-500" />
          <CardKpi t="Último inventário" v={(() => { const i = (q.data?.inv ?? []).find((x) => x.almoxarifado === almox); return i ? `#${i.numero}` : "—"; })()} sub="contagens atualizam o WMS na hora" borda="border-l-slate-300" />
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm">
          {abas.map(([k, l, n]) => <button key={k} type="button" onClick={() => setAba(k)} className={`rounded-md px-3 py-1.5 font-semibold ${aba === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{l}{n ? <span className="ml-1 rounded-full bg-amber-500 px-1.5 text-[10px] text-white">{n}</span> : null}</button>)}
        </div>
        {aba === "mapa" && <Mapa multi={q.data!.multi} almox={almox} ends={ends} porEnd={porEnd} sel={sel} setSel={setSel} onMovimentar={(s) => { setMov({ ...mov, tipo: "TRANSFERENCIA", sku: s.codigo_produto, lote: s.lote, origem: s.endereco_id, qtd: String(s.quantidade) }); if (!isConsulta) setAba("movimentar"); }} />}
        {aba === "onde" && <OndeEsta multi={q.data!.multi} saldos={q.data!.saldos} endPorId={endPorId} onSel={(e) => { setAlmox(e.almoxarifado); setSel(e.id); setAba("mapa"); }} />}
        {aba === "conferencia" && <ConferenciaEnderecos almox={almox} ends={ends} saldos={saldos} sel={sel} gestao={gestao} onFim={recarregar} />}
        {aba === "movimentar" && !isConsulta && <>
          <Movimentar almox={almox} ends={ends} saldos={saldos} itens={q.data!.itens} mov={mov} setMov={setMov} onFim={recarregar} multi={q.data!.multi} />
          <PosicoesLote almox={almox} ends={ends} saldos={saldos} itens={q.data!.itens} multi={q.data!.multi} onFim={recarregar} />
        </>}
        {aba === "historico" && <Rastreabilidade movs={q.data!.movs} endPorId={endPorId} />}
        {aba === "padronizar" && gestao && <Padronizar pendentes={pendentes} ends={ends} almox={almox} onFim={recarregar} />}
        {aba === "cadastro" && gestao && <Cadastro ends={ends} porEnd={porEnd} almox={almox} onFim={recarregar} />}
      </>}
    </div>
  );
}

function Mapa({ multi, almox, ends, porEnd, sel, setSel, onMovimentar }: { multi: Set<string>; almox: string; ends: Endereco[]; porEnd: Map<string, Saldo[]>; sel: string | null; setSel: (id: string | null) => void; onMovimentar: (s: Saldo) => void }) {
  const grade = ends.filter((e) => e.rua && e.nivel && e.ativo);
  const ruas = [...new Set(grade.map((e) => e.rua!))].sort();
  const niveis = [...new Set(grade.map((e) => e.nivel!))].sort((a, b) => Number(b) - Number(a));
  const areas = ends.filter((e) => !(e.rua && e.nivel) && e.ativo);
  const max = Math.max(1, ...[...porEnd.values()].map((v) => v.length));
  const cor = (n: number) => n === 0 ? "bg-muted text-muted-foreground" : n / max > 0.66 ? "bg-emerald-700 text-white" : n / max > 0.33 ? "bg-emerald-500 text-white" : "bg-emerald-200 text-emerald-900";
  const atual = ends.find((e) => e.id === sel); const conteudo = atual ? porEnd.get(atual.id) ?? [] : [];
  return (
    <Secao letra="•" titulo="Mapa de endereços">
      {!ends.length ? <p className="py-6 text-center text-sm text-muted-foreground">Nenhum endereço neste almoxarifado. Use "Sincronizar locais do inventário" ou cadastre na aba Cadastro de endereços.</p> : <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="overflow-x-auto">
          {ruas.length > 0 && <table className="border-separate border-spacing-1 text-center text-xs">
            <thead><tr><th className="px-1 text-[10px] font-semibold text-muted-foreground">nível \ rua</th>{ruas.map((r) => <th key={r} className="w-12 text-sm font-bold">{r}</th>)}</tr></thead>
            <tbody>{niveis.map((n) => <tr key={n}><th className="pr-1 text-sm font-bold text-muted-foreground">{n}</th>{ruas.map((r) => { const e = grade.find((x) => x.rua === r && x.nivel === n); if (!e) return <td key={r} className="h-11 w-12 rounded border border-dashed" />; const qt = porEnd.get(e.id)?.length ?? 0;
              return <td key={r}><button type="button" onClick={() => setSel(e.id === sel ? null : e.id)} title={`${e.codigo} · ${qt} posição(ões)`} className={`h-11 w-12 rounded font-semibold ${cor(qt)} ${e.id === sel ? "ring-2 ring-amber-500 ring-offset-1" : ""}`}><div>{e.codigo}</div><div className="text-[10px] font-normal opacity-80">{qt || "vazio"}</div></button></td>; })}</tr>)}</tbody>
          </table>}
          {areas.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{areas.map((e) => { const qt = porEnd.get(e.id)?.length ?? 0; return <button key={e.id} type="button" onClick={() => setSel(e.id === sel ? null : e.id)} className={`rounded-lg px-3 py-2 text-left text-xs ${cor(qt)} ${e.id === sel ? "ring-2 ring-amber-500 ring-offset-1" : ""}`}><div className="font-semibold"><MapPin className="mr-1 inline size-3" />{e.descricao || e.codigo}</div><div className="text-[10px] opacity-80">{e.codigo} · {qt || "vazio"}</div></button>; })}</div>}
          <p className="mt-2 text-[11px] text-muted-foreground">Cor = quantidade de posições (SKU + lote) no endereço. Clique para ver o conteúdo.</p>
        </div>
        <div className="rounded-lg border p-3">
          {!atual ? <p className="text-sm text-muted-foreground">Selecione um endereço no mapa.</p> : <>
            <div className="mb-2 flex items-baseline justify-between"><b className="text-lg">{atual.codigo}</b><span className="text-xs text-muted-foreground">{TIPOS_END[atual.tipo]}{atual.descricao ? ` · ${atual.descricao}` : ""}</span></div>
            {!conteudo.length ? <p className="text-sm text-muted-foreground">Endereço vazio.</p> : <div className="max-h-[420px] overflow-y-auto"><table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="py-1">SKU / produto</th><th>Lote</th><th className="text-right">Qtd</th><th /></tr></thead>
              <tbody>{conteudo.sort((a, b) => a.codigo_produto.localeCompare(b.codigo_produto)).map((s) => <tr key={s.id} className="border-t"><td className="py-1"><div className="font-mono">{s.codigo_produto}</div><div className="text-muted-foreground">{s.descricao}</div></td><td className="font-mono">{s.lote || "—"}{multi.has(`${almox}|${s.codigo_produto}|${s.lote}`) && <BadgeMulti />}</td><td className="text-right tabular-nums">{nf(s.quantidade, 3)} {s.unidade ?? ""}</td><td className="pl-1"><button type="button" title="Movimentar" onClick={() => onMovimentar(s)} className="text-sky-700 hover:text-sky-900"><ArrowRight className="size-4" /></button></td></tr>)}</tbody></table></div>}
          </>}
        </div>
      </div>}
    </Secao>
  );
}

function OndeEsta({ multi, saldos, endPorId, onSel }: { multi: Set<string>; saldos: Saldo[]; endPorId: Map<string, Endereco>; onSel: (e: Endereco) => void }) {
  const [t, setT] = useState("");
  const termo = t.trim().toLowerCase();
  const res = termo.length < 2 ? [] : saldos.filter((s) => `${s.codigo_produto} ${s.descricao ?? ""} ${s.lote}`.toLowerCase().includes(termo)).slice(0, 200);
  return (
    <Secao letra="•" titulo="Onde está?">
      <div className="relative max-w-xl"><Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" /><input className="h-9 w-full rounded-md border bg-background pl-8 pr-2 text-sm" placeholder="SKU, produto ou lote (todos os almoxarifados)" value={t} onChange={(e) => setT(e.target.value)} /></div>
      {termo.length >= 2 && (!res.length ? <p className="mt-3 text-sm text-muted-foreground">Nada endereçado com esse termo.</p> : <table className="mt-3 w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr><th>Almox.</th><th>Endereço</th><th>SKU / produto</th><th>Lote</th><th className="text-right">Qtd</th><th className="text-right">Atualizado</th></tr></thead>
        <tbody>{res.map((s) => { const e = endPorId.get(s.endereco_id)!; return <tr key={s.id} className="border-t"><td className="py-1 text-xs">{ALMOX_ROT(e.almoxarifado)}</td><td><button type="button" className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900 hover:bg-emerald-200" onClick={() => onSel(e)}>{e.codigo}</button></td><td><span className="font-mono text-xs">{s.codigo_produto}</span> {s.descricao}</td><td className="font-mono text-xs">{s.lote || "—"}{multi.has(`${e.almoxarifado}|${s.codigo_produto}|${s.lote}`) && <BadgeMulti />}</td><td className="text-right tabular-nums">{nf(s.quantidade, 3)} {s.unidade ?? ""}</td><td className="text-right text-xs text-muted-foreground">{dh(s.atualizado_em)}</td></tr>; })}</tbody></table>)}
    </Secao>
  );
}

function Movimentar({ almox, ends, saldos, itens, mov, setMov, onFim, multi }: { almox: string; ends: Endereco[]; saldos: Saldo[]; itens: any[]; mov: any; setMov: (m: any) => void; onFim: () => void; multi: Set<string> }) {
  const [salvando, setSalvando] = useState(false);
  const [manterMulti, setManterMulti] = useState(false);
  const t = TIPOS_MOV[mov.tipo];
  const produtos = useMemo(() => { const m = new Map<string, { d: string; u: string | null }>(); for (const s of saldos) m.set(s.codigo_produto, { d: s.descricao ?? "", u: s.unidade }); for (const i of itens) if (!m.has(i.codigo_produto)) m.set(i.codigo_produto, { d: i.descricao ?? "", u: i.unidade }); return m; }, [saldos, itens]);
  const origens = saldos.filter((s) => s.codigo_produto === mov.sku.trim() && (!mov.lote || s.lote === mov.lote.trim()));
  const lotes = [...new Set([...saldos.filter((s) => s.codigo_produto === mov.sku.trim()).map((s) => s.lote), ...itens.filter((i) => i.codigo_produto === mov.sku.trim()).map((i) => i.lote ?? "")])].filter(Boolean);
  const ativos = ends.filter((e) => e.ativo);
  const saldoOrigem = origens.find((s) => s.endereco_id === mov.origem)?.quantidade ?? 0;
  const qtdNum = Number(String(mov.qtd).replace(",", "."));
  const parcial = mov.tipo === "TRANSFERENCIA" && !!mov.origem && qtdNum > 0 && qtdNum < saldoOrigem;
  const jaMulti = multi.has(`${almox}|${mov.sku.trim()}|${mov.lote.trim()}`);
  async function salvar() {
    const qtd = Number(String(mov.qtd).replace(",", "."));
    setSalvando(true);
    const p = produtos.get(mov.sku.trim());
    const r = await sb.rpc("wms_movimentar", { p_tipo: mov.tipo, p_produto: mov.sku.trim(), p_lote: mov.lote.trim(), p_qtd: qtd, p_origem: t.origem ? mov.origem || null : null, p_destino: t.destino ? mov.destino || null : null, p_descricao: p?.d ?? null, p_unidade: p?.u ?? null, p_referencia: mov.ref || null, p_obs: mov.obs || null });
    setSalvando(false);
    if (r.error) return toast.error(r.error.message);
    if (parcial && manterMulti && !jaMulti) {
      const m = await sb.rpc("wms_marcar_multiposicao", { p_almox: almox, p_codigo: mov.sku.trim(), p_lote: mov.lote.trim(), p_ativo: true });
      if (m.error) toast.error(`Movimento registrado, mas não marquei o lote como multiposição: ${m.error.message}`);
    }
    toast.success(parcial && (manterMulti || jaMulti) ? "Movimento registrado. O lote fica nas duas posições." : "Movimento registrado."); setMov({ ...mov, qtd: "", ref: "", obs: "" }); setManterMulti(false); onFim();
  }
  return (
    <Secao letra="•" titulo={`Movimentar · ${ALMOX_ROT(almox)}`}>
      <div className="grid gap-2 md:grid-cols-4">
        <label className="text-xs font-semibold text-muted-foreground">Tipo<select className={inputCls} value={mov.tipo} onChange={(e) => setMov({ ...mov, tipo: e.target.value })}>{Object.entries(TIPOS_MOV).filter(([k]) => k !== "INVENTARIO").map(([k, v]) => <option key={k} value={k}>{v.rot}</option>)}</select></label>
        <label className="text-xs font-semibold text-muted-foreground">SKU<input className={inputCls} list="wms-produtos" value={mov.sku} onChange={(e) => setMov({ ...mov, sku: e.target.value, origem: "" })} placeholder="código do produto" /><datalist id="wms-produtos">{[...produtos].map(([c, v]) => <option key={c} value={c}>{v.d}</option>)}</datalist><span className="mt-0.5 block truncate text-[11px] font-normal">{produtos.get(mov.sku.trim())?.d}</span></label>
        <label className="text-xs font-semibold text-muted-foreground">Lote<input className={inputCls} list="wms-lotes" value={mov.lote} onChange={(e) => setMov({ ...mov, lote: e.target.value, origem: "" })} /><datalist id="wms-lotes">{lotes.map((l) => <option key={l} value={l} />)}</datalist></label>
        <label className="text-xs font-semibold text-muted-foreground">Quantidade{mov.tipo === "AJUSTE" ? " (negativa para baixar)" : ""}<input className={inputCls} inputMode="decimal" value={mov.qtd} onChange={(e) => setMov({ ...mov, qtd: e.target.value })} /></label>
        {t.origem && <label className="text-xs font-semibold text-muted-foreground md:col-span-2">Endereço de origem<select className={inputCls} value={mov.origem} onChange={(e) => { const s = origens.find((x) => x.endereco_id === e.target.value); setMov({ ...mov, origem: e.target.value, lote: s?.lote ?? mov.lote }); }}><option value="">{origens.length ? "— escolha —" : "SKU/lote sem saldo endereçado"}</option>{origens.map((s) => <option key={s.id} value={s.endereco_id}>{ends.find((e) => e.id === s.endereco_id)?.codigo} · lote {s.lote || "—"} · {nf(s.quantidade, 3)}</option>)}</select></label>}
        {t.destino && <label className="text-xs font-semibold text-muted-foreground md:col-span-2">Endereço de destino<select className={inputCls} value={mov.destino} onChange={(e) => setMov({ ...mov, destino: e.target.value })}><option value="">— escolha —</option>{ativos.map((e) => <option key={e.id} value={e.id}>{e.codigo}{e.descricao ? ` · ${e.descricao}` : ""}</option>)}</select></label>}
        <label className="text-xs font-semibold text-muted-foreground">Referência<input className={inputCls} value={mov.ref} onChange={(e) => setMov({ ...mov, ref: e.target.value })} placeholder="NF, OP, pedido, requisição" /></label>
        <label className="text-xs font-semibold text-muted-foreground md:col-span-2">Observação<input className={inputCls} value={mov.obs} onChange={(e) => setMov({ ...mov, obs: e.target.value })} /></label>
        <div className="flex items-end"><Button className="w-full" disabled={salvando || !mov.sku || !mov.qtd} onClick={salvar}>{salvando ? "Registrando…" : "Registrar movimento"}</Button></div>
      </div>
      {parcial && (jaMulti
        ? <p className="mt-2 rounded-md border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900">Este lote já está marcado em mais de uma posição: o restante ({nf(saldoOrigem - qtdNum, 3)}) continua na origem.</p>
        : <label className="mt-2 flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900"><input type="checkbox" className="mt-0.5" checked={manterMulti} onChange={(e) => setManterMulti(e.target.checked)} /><span><b>Opcional:</b> manter o lote em mais de uma posição (o restante, {nf(saldoOrigem - qtdNum, 3)}, continua na origem e as próximas conferências de endereço não juntam o lote num lugar só). Sem marcar, vale a regra padrão: a próxima contagem deixa o lote numa única posição.</span></label>)}
      <p className="mt-2 text-[11px] text-muted-foreground">O saldo por endereço é a camada física do WMS: não altera o saldo do ERP. Transferência entre almoxarifados continua no ERP; aqui só entre endereços do mesmo almoxarifado.</p>
    </Secao>
  );
}

function BadgeMulti() {
  return <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-sky-100 px-1 py-px align-middle font-sans text-[9px] font-semibold text-sky-800" title="Lote em mais de uma posição (opcional)"><Layers className="size-2.5" />várias posições</span>;
}

/** Opcional: distribuir um lote em mais de um endereço. Sem isso, cada lote tem uma posição só (padrão). */
function PosicoesLote({ almox, ends, saldos, itens, multi, onFim }: { almox: string; ends: Endereco[]; saldos: Saldo[]; itens: any[]; multi: Set<string>; onFim: () => void }) {
  const [sku, setSku] = useState(""); const [lote, setLote] = useState("");
  const [linhas, setLinhas] = useState<{ end: string; qtd: string }[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  const ativos = ends.filter((e) => e.ativo);
  const codEnd = (id: string) => ends.find((e) => e.id === id)?.codigo ?? "?";
  const produtos = useMemo(() => { const m = new Map<string, string>(); for (const s of saldos) m.set(s.codigo_produto, s.descricao ?? ""); for (const i of itens) if (!m.has(i.codigo_produto)) m.set(i.codigo_produto, i.descricao ?? ""); return m; }, [saldos, itens]);
  const lotes = [...new Set([...saldos.filter((s) => s.codigo_produto === sku.trim()).map((s) => s.lote), ...itens.filter((i) => i.codigo_produto === sku.trim()).map((i) => i.lote ?? "")])];
  const atuais = saldos.filter((s) => s.codigo_produto === sku.trim() && s.lote === lote.trim());
  const ehMulti = multi.has(`${almox}|${sku.trim()}|${lote.trim()}`);
  const total = atuais.reduce((a, s) => a + s.quantidade, 0);
  const novoTotal = (linhas ?? []).reduce((a, l) => a + (Number(l.qtd.replace(",", ".")) || 0), 0);
  const editar = () => setLinhas(atuais.length ? atuais.map((s) => ({ end: codEnd(s.endereco_id), qtd: String(s.quantidade).replace(".", ",") })).concat(atuais.length === 1 ? [{ end: "", qtd: "" }] : []) : [{ end: "", qtd: "" }, { end: "", qtd: "" }]);
  async function salvar() {
    const lista = (linhas ?? []).filter((l) => l.end.trim() || l.qtd.trim()).map((l) => ({ endereco: l.end.trim(), qtd: Number(l.qtd.replace(",", ".")) }));
    if (!lista.length || lista.some((l) => !l.endereco || !(l.qtd > 0))) return toast.error("Cada posição precisa de endereço e quantidade maior que zero.");
    if (new Set(lista.map((l) => l.endereco.toUpperCase())).size !== lista.length) return toast.error("Há endereço repetido: some as quantidades numa linha só.");
    if (total > 0 && Math.abs(novoTotal - total) > 1e-9 && !confirm(`O total das posições (${nf(novoTotal, 3)}) é diferente do saldo endereçado hoje (${nf(total, 3)}). A diferença vira ajuste no WMS (não mexe no ERP). Continuar?`)) return;
    setSalvando(true);
    const r = await sb.rpc("wms_definir_posicoes_lote", { p_almox: almox, p_codigo: sku.trim(), p_lote: lote.trim(), p_posicoes: lista, p_descricao: produtos.get(sku.trim()) || null, p_referencia: null });
    setSalvando(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(lista.length > 1 ? `Lote distribuído em ${lista.length} posições.` : "Lote com uma única posição (padrão).");
    setLinhas(null); onFim();
  }
  async function desmarcar() {
    if (!confirm("Voltar à regra padrão (uma posição por lote)? As posições atuais ficam como estão até a próxima contagem, que junta o lote no endereço contado.")) return;
    const r = await sb.rpc("wms_marcar_multiposicao", { p_almox: almox, p_codigo: sku.trim(), p_lote: lote.trim(), p_ativo: false });
    if (r.error) return toast.error(r.error.message); toast.success("Lote voltou à regra de posição única."); onFim();
  }
  return (
    <Secao letra="•" titulo="Lote em mais de uma posição (opcional)">
      <p className="mb-2 text-xs text-muted-foreground">A regra padrão continua: cada lote fica num endereço só. Use esta opção apenas quando parte de um lote estiver guardada em outro endereço. O lote distribuído aparece com a etiqueta <BadgeMulti />, e as conferências de endereço passam a corrigir só o endereço conferido, sem juntar o lote.</p>
      <div className="grid gap-2 md:grid-cols-4">
        <label className="text-xs font-semibold text-muted-foreground">SKU<input className={inputCls} list="wms-pos-produtos" value={sku} onChange={(e) => { setSku(e.target.value); setLinhas(null); }} placeholder="código do produto" /><datalist id="wms-pos-produtos">{[...produtos].map(([c, d]) => <option key={c} value={c}>{d}</option>)}</datalist><span className="mt-0.5 block truncate text-[11px] font-normal">{produtos.get(sku.trim())}</span></label>
        <label className="text-xs font-semibold text-muted-foreground">Lote<input className={inputCls} list="wms-pos-lotes" value={lote} onChange={(e) => { setLote(e.target.value); setLinhas(null); }} /><datalist id="wms-pos-lotes">{lotes.map((l) => <option key={l} value={l} />)}</datalist></label>
        <div className="text-xs md:col-span-2">
          <div className="font-semibold text-muted-foreground">Posições atuais {ehMulti && <BadgeMulti />}</div>
          {!sku.trim() ? <p className="mt-1 text-muted-foreground">Escolha o SKU e o lote.</p> : !atuais.length ? <p className="mt-1 text-muted-foreground">Lote sem saldo endereçado neste almoxarifado.</p>
            : <div className="mt-1 flex flex-wrap gap-1">{atuais.map((s) => <span key={s.id} className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">{codEnd(s.endereco_id)} · {nf(s.quantidade, 3)}</span>)}<span className="px-1 text-muted-foreground">total {nf(total, 3)}</span></div>}
        </div>
      </div>
      {sku.trim() && !linhas && <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={editar}><Layers className="mr-1 size-4" />Distribuir em posições</Button>{ehMulti && <Button size="sm" variant="ghost" onClick={desmarcar}>Voltar à posição única</Button>}</div>}
      {linhas && <div className="mt-3 space-y-1.5 rounded-lg border border-sky-200 bg-sky-50/50 p-3">
        {linhas.map((l, i) => <div key={i} className="flex items-center gap-2">
          <select className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" value={l.end} onChange={(e) => setLinhas(linhas.map((x, j) => j === i ? { ...x, end: e.target.value } : x))}><option value="">— endereço —</option>{ativos.map((e) => <option key={e.id} value={e.codigo}>{e.codigo}{e.descricao ? ` · ${e.descricao}` : ""}</option>)}</select>
          <input className="h-9 w-28 rounded-md border bg-background px-2 text-right text-sm" inputMode="decimal" placeholder="Qtd" value={l.qtd} onChange={(e) => setLinhas(linhas.map((x, j) => j === i ? { ...x, qtd: e.target.value } : x))} />
          <button type="button" className="grid size-8 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setLinhas(linhas.filter((_, j) => j !== i))} aria-label="Remover posição"><X className="size-4" /></button>
        </div>)}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" variant="outline" onClick={() => setLinhas([...linhas, { end: "", qtd: "" }])}><Plus className="mr-1 size-4" />Posição</Button>
          <Button size="sm" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar posições"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setLinhas(null)}>Cancelar</Button>
          <span className="ml-auto text-xs text-muted-foreground">Total: <b className={total > 0 && Math.abs(novoTotal - total) > 1e-9 ? "text-amber-700" : ""}>{nf(novoTotal, 3)}</b>{total > 0 && <> · endereçado hoje {nf(total, 3)}</>}</span>
        </div>
        <p className="text-[11px] text-muted-foreground">Com uma linha só, o lote volta a ter posição única. Fica registrado na rastreabilidade (camada física do WMS; não altera o ERP).</p>
      </div>}
    </Secao>
  );
}

function Rastreabilidade({ movs, endPorId }: { movs: Mov[]; endPorId: Map<string, Endereco> }) {
  const [t, setT] = useState(""); const [tipo, setTipo] = useState("");
  const termo = t.trim().toLowerCase();
  const lista = movs.filter((m) => (!tipo || m.tipo === tipo) && (!termo || `${m.codigo_produto} ${m.descricao ?? ""} ${m.lote} ${endPorId.get(m.origem_id ?? "")?.codigo ?? ""} ${endPorId.get(m.destino_id ?? "")?.codigo ?? ""} ${m.referencia ?? ""} ${m.usuario_nome ?? ""}`.toLowerCase().includes(termo))).slice(0, 300);
  return (
    <Secao letra="•" titulo="Rastreabilidade (histórico de movimentos)">
      <div className="mb-2 flex flex-wrap gap-2"><div className="relative min-w-[240px] flex-1"><Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" /><input className="h-9 w-full rounded-md border bg-background pl-8 pr-2 text-sm" placeholder="SKU, lote, endereço, referência ou usuário" value={t} onChange={(e) => setT(e.target.value)} /></div>
        <select className="h-9 rounded-md border bg-background px-2 text-sm" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS_MOV).map(([k, v]) => <option key={k} value={k}>{v.rot}</option>)}</select></div>
      {!lista.length ? <p className="py-4 text-center text-sm text-muted-foreground">Nenhum movimento.</p> : <div className="max-h-[480px] overflow-auto"><table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="py-1">Data</th><th>Tipo</th><th>SKU / produto</th><th>Lote</th><th className="text-right">Qtd</th><th>De → Para</th><th>Usuário</th><th>Referência / obs.</th></tr></thead>
        <tbody>{lista.map((m) => <tr key={m.id} className="border-t align-top"><td className="py-1 whitespace-nowrap">{dh(m.criado_em)}</td><td><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${TIPOS_MOV[m.tipo]?.cor}`}>{TIPOS_MOV[m.tipo]?.rot ?? m.tipo}</span></td><td><span className="font-mono">{m.codigo_produto}</span> <span className="text-muted-foreground">{m.descricao}</span></td><td className="font-mono">{m.lote || "—"}</td><td className="text-right tabular-nums">{nf(m.quantidade, 3)}</td><td className="whitespace-nowrap font-semibold">{endPorId.get(m.origem_id ?? "")?.codigo ?? "·"} → {endPorId.get(m.destino_id ?? "")?.codigo ?? "·"}</td><td>{m.usuario_nome ?? "—"}</td><td className="text-muted-foreground">{[m.referencia, m.observacao].filter(Boolean).join(" · ")}</td></tr>)}</tbody></table></div>}
    </Secao>
  );
}

function Padronizar({ pendentes, ends, almox, onFim }: { pendentes: any[]; ends: Endereco[]; almox: string; onFim: () => void }) {
  async function mapear(texto: string, endereco_id: string | null, ignorar = false) {
    const r = await sb.from("wms_de_para").update({ endereco_id, ignorar, atualizado_em: new Date().toISOString() }).eq("almoxarifado", almox).eq("texto", texto);
    if (r.error) return toast.error(r.error.message); toast.success(ignorar ? "Texto ignorado." : "Local padronizado."); onFim();
  }
  async function criarEMapear(texto: string) {
    const codigo = prompt(`Código do novo endereço para "${texto}" (ex.: QUA-E1-P3, CAIXA-AMOSTRA):`, texto.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 30)); if (!codigo) return;
    const r = await sb.from("wms_enderecos").insert({ almoxarifado: almox, codigo: codigo.trim().toUpperCase(), tipo: "outro", descricao: texto.slice(0, 80) }).select("id").single();
    if (r.error) return toast.error(r.error.message); await mapear(texto, r.data.id);
  }
  return (
    <Secao letra="•" titulo={`Padronizar locais digitados nas contagens (${pendentes.length})`}>
      {!pendentes.length ? <p className="text-sm text-muted-foreground">Todos os locais deste almoxarifado já apontam para um endereço.</p> : <>
        <p className="mb-2 text-xs text-muted-foreground">Escolha o endereço correspondente a cada texto livre (ou crie um). Depois, use "Carregar saldo de um inventário" para levar esses itens ao mapa.</p>
        <table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr><th>Texto na contagem</th><th>Endereço</th><th /></tr></thead>
          <tbody>{pendentes.map((d) => <tr key={d.texto} className="border-t"><td className="py-1">{d.texto}</td><td><select className="h-8 w-48 rounded-md border bg-background px-1 text-xs" value="" onChange={(e) => e.target.value && mapear(d.texto, e.target.value)}><option value="">— escolher endereço —</option>{ends.filter((e) => e.ativo).map((e) => <option key={e.id} value={e.id}>{e.codigo}</option>)}</select></td>
            <td className="space-x-1 text-right"><Button size="sm" variant="outline" className="h-7" onClick={() => criarEMapear(d.texto)}>Criar endereço</Button><Button size="sm" variant="ghost" className="h-7" onClick={() => mapear(d.texto, null, true)}>Ignorar</Button></td></tr>)}</tbody></table>
      </>}
    </Secao>
  );
}

function Cadastro({ ends, porEnd, almox, onFim }: { ends: Endereco[]; porEnd: Map<string, Saldo[]>; almox: string; onFim: () => void }) {
  const [novo, setNovo] = useState({ codigo: "", tipo: "estante", descricao: "" });
  const [grade, setGrade] = useState({ ruas: "A-L", niveis: "6" });
  async function criar(lista: { codigo: string; tipo: string; descricao?: string | null }[]) {
    const linhas = lista.map((x) => { const c = x.codigo.trim().toUpperCase(); const m = c.match(/^([A-Z])([0-9]{1,2})$/); return { almoxarifado: almox, codigo: c, tipo: x.tipo, rua: m?.[1] ?? null, nivel: m?.[2] ?? null, descricao: x.descricao || null }; });
    const r = await sb.from("wms_enderecos").upsert(linhas, { onConflict: "almoxarifado,codigo", ignoreDuplicates: true }).select("id");
    if (r.error) return toast.error(r.error.message); toast.success(`${r.data?.length ?? 0} endereço(s) criado(s).`); onFim();
  }
  function gerarGrade() {
    const [a, b] = grade.ruas.toUpperCase().split("-").map((x) => x.trim().charCodeAt(0)); const n = Math.min(20, Math.max(1, Number(grade.niveis) || 1));
    if (!a || !b || b < a) return toast.error("Ruas no formato A-L.");
    const lista = []; for (let c = a; c <= b; c++) for (let i = 1; i <= n; i++) lista.push({ codigo: `${String.fromCharCode(c)}${i}`, tipo: "estante" });
    if (confirm(`Criar até ${lista.length} endereços (${grade.ruas} × níveis 1–${n}) em ${ALMOX_ROT(almox)}? Os que já existem são mantidos.`)) criar(lista);
  }
  async function alternar(e: Endereco) {
    if (e.ativo && porEnd.has(e.id)) return toast.error("Endereço com saldo: transfira o conteúdo antes de inativar.");
    const r = await sb.from("wms_enderecos").update({ ativo: !e.ativo }).eq("id", e.id); if (r.error) return toast.error(r.error.message); onFim();
  }
  async function editar(e: Endereco, campo: "descricao" | "tipo", v: string) {
    const r = await sb.from("wms_enderecos").update({ [campo]: v || null }).eq("id", e.id); if (r.error) return toast.error(r.error.message); onFim();
  }
  return (
    <Secao letra="•" titulo={`Cadastro de endereços · ${ALMOX_ROT(almox)}`}>
      <div className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border p-2">
        <label className="text-xs font-semibold text-muted-foreground">Código<input className={inputCls + " w-32"} value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} placeholder="B2, DOCA-1" /></label>
        <label className="text-xs font-semibold text-muted-foreground">Tipo<select className={inputCls} value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>{Object.entries(TIPOS_END).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="min-w-[200px] flex-1 text-xs font-semibold text-muted-foreground">Descrição<input className={inputCls} value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} /></label>
        <Button size="sm" disabled={!novo.codigo.trim()} onClick={() => { criar([novo]); setNovo({ codigo: "", tipo: "estante", descricao: "" }); }}>Adicionar</Button>
        <span className="mx-2 h-8 w-px bg-border" />
        <label className="text-xs font-semibold text-muted-foreground">Ruas<input className={inputCls + " w-20"} value={grade.ruas} onChange={(e) => setGrade({ ...grade, ruas: e.target.value })} /></label>
        <label className="text-xs font-semibold text-muted-foreground">Níveis<input className={inputCls + " w-16"} value={grade.niveis} onChange={(e) => setGrade({ ...grade, niveis: e.target.value })} /></label>
        <Button size="sm" variant="outline" onClick={gerarGrade}><Upload className="mr-1 size-3.5" />Gerar grade</Button>
      </div>
      <div className="max-h-[420px] overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground"><tr><th>Código</th><th>Tipo</th><th>Rua</th><th>Nível</th><th>Descrição</th><th className="text-right">Posições</th><th className="text-right">Situação</th></tr></thead>
        <tbody>{ends.map((e) => <tr key={e.id} className={`border-t ${e.ativo ? "" : "opacity-50"}`}><td className="py-1 font-semibold">{e.codigo}</td>
          <td><select className="h-7 rounded border bg-background px-1 text-xs" value={e.tipo} onChange={(ev) => editar(e, "tipo", ev.target.value)}>{Object.entries(TIPOS_END).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
          <td>{e.rua ?? "—"}</td><td>{e.nivel ?? "—"}</td>
          <td><input className="h-7 w-full rounded border bg-background px-1 text-xs" defaultValue={e.descricao ?? ""} onBlur={(ev) => ev.target.value !== (e.descricao ?? "") && editar(e, "descricao", ev.target.value.trim())} /></td>
          <td className="text-right tabular-nums">{porEnd.get(e.id)?.length ?? 0}</td>
          <td className="text-right"><Button size="sm" variant="ghost" className="h-7" onClick={() => alternar(e)}>{e.ativo ? "Ativo" : "Inativo"}</Button></td></tr>)}</tbody></table></div>
    </Secao>
  );
}
