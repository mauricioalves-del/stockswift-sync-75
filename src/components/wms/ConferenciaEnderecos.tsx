// Conferência de endereços do WMS: gera pela tela a lista do que o sistema diz estar em cada endereço
// (por rua, nível, área ou endereço do mapa), o conferente marca no local e a gestão corrige o WMS.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardList, Download, MapPin, Plus, Printer, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Secao } from "@/components/abast-dash/comum";
import { Button } from "@/components/ui/button";
import { nf, sb } from "@/components/logistica/ui";

type Endereco = { id: string; almoxarifado: string; codigo: string; tipo: string; rua: string | null; nivel: string | null; descricao: string | null; ativo: boolean };
type Saldo = { id: string; endereco_id: string; codigo_produto: string; lote: string; descricao: string | null; unidade: string | null; quantidade: number };
type Conf = { id: string; numero: number; almoxarifado: string; titulo: string | null; filtro: any; as_cegas: boolean; status: string; criado_em: string; concluido_em: string | null };
type Item = { id: number; conferencia_id: string; endereco_id: string; codigo_produto: string | null; lote: string; descricao: string | null; unidade: string | null; qtd_sistema: number | null; listado: boolean;
  resultado: string | null; endereco_encontrado_id: string | null; qtd_encontrada: number | null; observacao: string | null; conferido_em: string | null; corrigido_em: string | null };

const RES: Record<string, [string, string]> = {
  OK: ["Está no local", "bg-emerald-100 text-emerald-800"], AUSENTE: ["Não está", "bg-red-100 text-red-800"],
  OUTRO_ENDERECO: ["Em outro endereço", "bg-amber-100 text-amber-800"], NAO_LISTADO: ["Fora da lista", "bg-violet-100 text-violet-800"], VAZIO: ["Endereço vazio", "bg-emerald-100 text-emerald-800"],
};
const dh = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const ordemEnd = (a: Endereco, b: Endereco) => (a.rua ?? "~").localeCompare(b.rua ?? "~") || Number(a.nivel ?? 99) - Number(b.nivel ?? 99) || a.codigo.localeCompare(b.codigo);
const divergente = (i: Item) => i.resultado === "AUSENTE" || i.resultado === "OUTRO_ENDERECO" || i.resultado === "NAO_LISTADO";

export function ConferenciaEnderecos({ almox, ends, saldos, sel, gestao, onFim }: { almox: string; ends: Endereco[]; saldos: Saldo[]; sel: string | null; gestao: boolean; onFim: () => void }) {
  const qc = useQueryClient();
  const [aberta, setAberta] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const q = useQuery({ queryKey: ["wms-conf", almox], queryFn: async () => {
    const r = await sb.from("wms_conferencias").select("*").eq("almoxarifado", almox).order("criado_em", { ascending: false }).limit(20);
    if (r.error) throw r.error; return r.data as Conf[]; } });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["wms-conf", almox] });
  const atual = q.data?.find((c) => c.id === aberta) ?? null;

  return (
    <Secao letra="•" titulo="Conferência de endereços · lista com o saldo atual para verificar se os locais estão certos"
      acao={!gerando && !atual ? <Button size="sm" onClick={() => setGerando(true)}><ClipboardList className="size-4" />Gerar lista de conferência</Button> : undefined}>
      {gerando ? <Gerar almox={almox} ends={ends} saldos={saldos} sel={sel} onCancelar={() => setGerando(false)} onCriada={(id) => { setGerando(false); setAberta(id); recarregar(); }} />
        : atual ? <Conferir conf={atual} ends={ends} saldos={saldos} gestao={gestao} onVoltar={() => setAberta(null)} onMudou={() => { recarregar(); onFim(); }} />
        : <Lista confs={q.data ?? []} loading={q.isLoading} onAbrir={setAberta} />}
    </Secao>
  );
}

function Lista({ confs, loading, onAbrir }: { confs: Conf[]; loading: boolean; onAbrir: (id: string) => void }) {
  if (loading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (!confs.length) return <p className="text-sm text-muted-foreground">Nenhuma conferência neste almoxarifado. Gere uma lista por SKU (todos os endereços onde o produto tem saldo) ou por rua, nível, área ou endereço do mapa.</p>;
  return (
    <div className="divide-y rounded-lg border text-sm">{confs.map((c) => (
      <button key={c.id} type="button" onClick={() => onAbrir(c.id)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-muted/50">
        <b>#{c.numero}</b><span>{c.titulo}</span>
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${c.status === "ABERTA" ? "bg-sky-100 text-sky-800" : c.status === "CONCLUIDA" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>{c.status === "ABERTA" ? "Em conferência" : c.status === "CONCLUIDA" ? "Concluída" : "Cancelada"}</span>
        {c.as_cegas && <span className="text-[11px] text-muted-foreground">às cegas</span>}
        <span className="ml-auto text-xs text-muted-foreground">{dh(c.criado_em)}</span>
      </button>))}</div>
  );
}

function Gerar({ almox, ends, saldos, sel, onCancelar, onCriada }: { almox: string; ends: Endereco[]; saldos: Saldo[]; sel: string | null; onCancelar: () => void; onCriada: (id: string) => void }) {
  const ativos = ends.filter((e) => e.ativo);
  const ruas = [...new Set(ativos.map((e) => e.rua).filter(Boolean) as string[])].sort();
  const niveis = [...new Set(ativos.map((e) => e.nivel).filter(Boolean) as string[])].sort((a, b) => Number(a) - Number(b));
  const areas = ativos.filter((e) => !(e.rua && e.nivel));
  const [fRuas, setFRuas] = useState<string[]>([]); const [fNiveis, setFNiveis] = useState<string[]>([]); const [fAreas, setFAreas] = useState<string[]>([]);
  const [modo, setModo] = useState<"sku" | "endereco">(sel ? "endereco" : "sku");
  const [skus, setSkus] = useState<string[]>([]); const [buscaSku, setBuscaSku] = useState("");
  const produtosSaldo = useMemo(() => { const m = new Map<string, { d: string; qtd: number; pos: number; u: string | null }>(); for (const s of saldos) { const x = m.get(s.codigo_produto) ?? { d: s.descricao ?? "", qtd: 0, pos: 0, u: s.unidade }; x.qtd += Number(s.quantidade) || 0; x.pos += 1; m.set(s.codigo_produto, x); } return m; }, [saldos]);
  const sugestoes = useMemo(() => { const t = buscaSku.trim().toLowerCase(); if (t.length < 2) return []; return [...produtosSaldo.entries()].filter(([k, v]) => !skus.includes(k) && `${k} ${v.d}`.toLowerCase().includes(t)).slice(0, 30); }, [buscaSku, produtosSaldo, skus]);
  const [soSel, setSoSel] = useState(!!sel); const [cegas, setCegas] = useState(false); const [vazios, setVazios] = useState(true); const [salvando, setSalvando] = useState(false);
  const endSel = ends.find((e) => e.id === sel);
  const escolhidos = useMemo(() => {
    if (modo === "sku") { const ids = new Set(saldos.filter((s) => skus.includes(s.codigo_produto)).map((s) => s.endereco_id)); return ends.filter((e) => ids.has(e.id)).sort(ordemEnd); }
    if (soSel && endSel) return [endSel];
    const temGrade = fRuas.length || fNiveis.length; const temFiltro = temGrade || fAreas.length;
    return ativos.filter((e) => !temFiltro ? true
      : (e.rua && e.nivel && temGrade && (!fRuas.length || fRuas.includes(e.rua)) && (!fNiveis.length || fNiveis.includes(e.nivel))) || fAreas.includes(e.id)).sort(ordemEnd);
  }, [modo, skus, saldos, ends, soSel, endSel, fRuas, fNiveis, fAreas, ativos]);
  const ids = new Set(escolhidos.map((e) => e.id));
  const linhas = saldos.filter((s) => ids.has(s.endereco_id) && (modo !== "sku" || skus.includes(s.codigo_produto)));
  const vaziosQt = escolhidos.filter((e) => !linhas.some((s) => s.endereco_id === e.id)).length;
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`;
  const alterna = (l: string[], set: (x: string[]) => void, v: string) => set(l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

  async function criar() {
    if (modo === "sku" && !skus.length) return toast.error("Escolha ao menos um SKU.");
    if (!escolhidos.length) return toast.error(modo === "sku" ? "Os SKUs escolhidos não têm saldo endereçado neste almoxarifado." : "Nenhum endereço no filtro.");
    if (modo === "endereco" && !linhas.length && !vazios) return toast.error("Os endereços escolhidos estão vazios no sistema: marque “incluir endereços vazios” para conferir.");
    setSalvando(true);
    try {
      const comVazios = modo === "endereco" && vazios;
      const desc = modo === "sku" ? `SKU ${skus.join(", ")}`.slice(0, 200) : soSel && endSel ? `Endereço ${endSel.codigo}` : [fRuas.length ? `Rua ${fRuas.join(", ")}` : "", fNiveis.length ? `Nível ${fNiveis.join(", ")}` : "", fAreas.length ? ends.filter((e) => fAreas.includes(e.id)).map((e) => e.codigo).join(", ") : ""].filter(Boolean).join(" · ") || "Todos os endereços";
      const c = await sb.from("wms_conferencias").insert({ almoxarifado: almox, titulo: desc, as_cegas: cegas, filtro: modo === "sku" ? { skus } : { ruas: fRuas, niveis: fNiveis, areas: fAreas, endereco: soSel ? sel : null, vazios } }).select("id").single();
      if (c.error) throw c.error;
      const itens = [
        ...linhas.map((s) => ({ conferencia_id: c.data.id, endereco_id: s.endereco_id, codigo_produto: s.codigo_produto, lote: s.lote ?? "", descricao: s.descricao, unidade: s.unidade, qtd_sistema: s.quantidade })),
        ...(comVazios ? escolhidos.filter((e) => !linhas.some((s) => s.endereco_id === e.id)).map((e) => ({ conferencia_id: c.data.id, endereco_id: e.id, codigo_produto: null, lote: "", descricao: null, unidade: null, qtd_sistema: null })) : []),
      ];
      for (let i = 0; i < itens.length; i += 500) { const r = await sb.from("wms_conferencia_itens").insert(itens.slice(i, i + 500)); if (r.error) throw r.error; }
      toast.success(`Lista gerada: ${escolhidos.length} endereço(s), ${linhas.length} posição(ões).`); onCriada(c.data.id);
    } catch (e: any) { toast.error(e?.message ?? String(e)); } finally { setSalvando(false); }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex gap-1 rounded-lg bg-muted p-1 text-xs font-semibold">
        <button type="button" onClick={() => setModo("sku")} className={`flex-1 rounded-md px-3 py-1.5 ${modo === "sku" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Por SKU</button>
        <button type="button" onClick={() => setModo("endereco")} className={`flex-1 rounded-md px-3 py-1.5 ${modo === "endereco" ? "bg-background shadow-sm" : "text-muted-foreground"}`}>Por endereço (rua, nível, área)</button>
      </div>
      {modo === "sku" ? <div>
        <div className="mb-1 text-xs font-semibold text-muted-foreground">SKUs a conferir (a lista traz todos os endereços onde cada um tem saldo atual)</div>
        {skus.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{skus.map((k) => <button key={k} type="button" className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold" title="Remover" onClick={() => setSkus(skus.filter((x) => x !== k))}><span className="font-mono">{k}</span> {produtosSaldo.get(k)?.d.slice(0, 30)} ×</button>)}</div>}
        <input className="h-9 w-full max-w-xl rounded-md border bg-background px-2" placeholder="Buscar SKU ou produto com saldo neste almoxarifado" value={buscaSku} onChange={(e) => setBuscaSku(e.target.value)} />
        {sugestoes.length > 0 && <div className="mt-1 max-h-56 max-w-xl overflow-y-auto rounded-md border">{sugestoes.map(([k, v]) => (
          <button key={k} type="button" onClick={() => { setSkus([...skus, k]); setBuscaSku(""); }} className="flex w-full items-center gap-2 border-b px-2 py-1.5 text-left last:border-b-0 hover:bg-muted/50">
            <span className="font-mono text-xs">{k}</span><span className="flex-1">{v.d}</span><span className="text-xs text-muted-foreground">{nf(v.qtd, 2)} {v.u ?? ""} · {v.pos} posição(ões)</span>
          </button>))}</div>}
      </div> : <>
      {endSel && <label className="flex items-center gap-2"><input type="checkbox" checked={soSel} onChange={(e) => setSoSel(e.target.checked)} />Só o endereço selecionado no mapa: <b>{endSel.codigo}</b></label>}
      {!soSel && <>
        {ruas.length > 0 && <div><div className="mb-1 text-xs font-semibold text-muted-foreground">Ruas (nenhuma = todas)</div><div className="flex flex-wrap gap-1">{ruas.map((r) => <button key={r} type="button" className={chip(fRuas.includes(r))} onClick={() => alterna(fRuas, setFRuas, r)}>{r}</button>)}</div></div>}
        {niveis.length > 0 && <div><div className="mb-1 text-xs font-semibold text-muted-foreground">Níveis (nenhum = todos)</div><div className="flex flex-wrap gap-1">{niveis.map((n) => <button key={n} type="button" className={chip(fNiveis.includes(n))} onClick={() => alterna(fNiveis, setFNiveis, n)}>{n}</button>)}</div></div>}
        {areas.length > 0 && <div><div className="mb-1 text-xs font-semibold text-muted-foreground">Áreas</div><div className="flex flex-wrap gap-1">{areas.map((a) => <button key={a.id} type="button" className={chip(fAreas.includes(a.id))} onClick={() => alterna(fAreas, setFAreas, a.id)}>{a.descricao || a.codigo}</button>)}</div></div>}
      </>}
      </>}
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" checked={cegas} onChange={(e) => setCegas(e.target.checked)} />Conferência às cegas (sem mostrar quantidades)</label>
        {modo === "endereco" && <label className="flex items-center gap-2"><input type="checkbox" checked={vazios} onChange={(e) => setVazios(e.target.checked)} />Incluir endereços vazios (confirmar que estão vazios)</label>}
      </div>
      <p className="rounded-md bg-muted px-3 py-2"><b>{nf(escolhidos.length)}</b> endereço(s) · <b>{nf(linhas.length)}</b> posição(ões) SKU+lote · {nf(new Set(linhas.map((l) => l.codigo_produto)).size)} SKU(s){modo === "endereco" && vazios && vaziosQt ? ` · ${vaziosQt} vazio(s)` : ""} · saldo atual {nf(linhas.reduce((t, l) => t + (Number(l.quantidade) || 0), 0), 2)}</p>
      {linhas.length > 0 && linhas.length <= 300 && <div className="max-h-64 overflow-y-auto rounded-md border"><table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="p-1.5">Endereço</th><th>SKU / produto</th><th>Lote</th><th className="pr-2 text-right">Saldo atual</th></tr></thead>
        <tbody>{[...linhas].sort((a, b) => ordemEnd(ends.find((e) => e.id === a.endereco_id)!, ends.find((e) => e.id === b.endereco_id)!) || a.codigo_produto.localeCompare(b.codigo_produto)).map((l) => <tr key={l.id} className="border-t"><td className="p-1.5 font-semibold">{ends.find((e) => e.id === l.endereco_id)?.codigo}</td><td><span className="font-mono">{l.codigo_produto}</span> {l.descricao}</td><td className="font-mono">{l.lote || "—"}</td><td className="pr-2 text-right tabular-nums">{nf(l.quantidade, 2)} {l.unidade ?? ""}</td></tr>)}</tbody></table></div>}
      <div className="flex gap-2"><Button variant="outline" onClick={onCancelar}>Cancelar</Button><Button disabled={salvando} onClick={() => void criar()}>{salvando ? "Gerando…" : "Gerar lista"}</Button></div>
    </div>
  );
}

function Conferir({ conf, ends, saldos, gestao, onVoltar, onMudou }: { conf: Conf; ends: Endereco[]; saldos: Saldo[]; gestao: boolean; onVoltar: () => void; onMudou: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["wms-conf-itens", conf.id], queryFn: async () => {
    const r = await sb.from("wms_conferencia_itens").select("*").eq("conferencia_id", conf.id).order("id").limit(10000);
    if (r.error) throw r.error; return (r.data as any[]).map((x) => ({ ...x, qtd_sistema: x.qtd_sistema == null ? null : +x.qtd_sistema, qtd_encontrada: x.qtd_encontrada == null ? null : +x.qtd_encontrada })) as Item[]; } });
  const recarregar = () => qc.invalidateQueries({ queryKey: ["wms-conf-itens", conf.id] });
  const [filtro, setFiltro] = useState<"todos" | "pendentes" | "divergentes">("todos");
  const [novo, setNovo] = useState<Record<string, { sku: string; lote: string; qtd: string }>>({});
  const endPorId = useMemo(() => new Map(ends.map((e) => [e.id, e])), [ends]);
  const aberta = conf.status === "ABERTA"; const itens = q.data ?? [];
  const grupos = useMemo(() => {
    const m = new Map<string, Item[]>(); for (const i of itens) m.set(i.endereco_id, [...(m.get(i.endereco_id) ?? []), i]);
    return [...m.entries()].map(([id, l]) => ({ e: endPorId.get(id), l })).filter((g) => g.e).sort((a, b) => ordemEnd(a.e!, b.e!));
  }, [itens, endPorId]);
  const listados = itens.filter((i) => i.listado);
  const feitos = listados.filter((i) => i.resultado).length;
  const divs = itens.filter(divergente);
  const produtos = useMemo(() => { const m = new Map<string, { d: string | null; u: string | null }>(); for (const s of saldos) m.set(s.codigo_produto, { d: s.descricao, u: s.unidade }); return m; }, [saldos]);
  const saldoAgora = useMemo(() => new Map(saldos.map((s) => [`${s.endereco_id}|${s.codigo_produto}|${s.lote ?? ""}`, Number(s.quantidade)])), [saldos]);

  async function marcar(i: Item, resultado: string | null, extra: Partial<Item> = {}) {
    const r = await sb.from("wms_conferencia_itens").update({ resultado, conferido_em: resultado ? new Date().toISOString() : null, conferido_por: resultado ? (await sb.auth.getUser()).data.user?.id : null, endereco_encontrado_id: null, ...extra }).eq("id", i.id);
    if (r.error) return toast.error(r.error.message); recarregar();
  }
  async function adicionar(endId: string) {
    const n = novo[endId]; const qtd = n?.qtd ? Number(n.qtd.replace(",", ".")) : null;
    if (!n?.sku.trim()) return toast.error("Informe o SKU encontrado.");
    if (qtd != null && !(qtd >= 0)) return toast.error("Quantidade inválida.");
    const p = produtos.get(n.sku.trim());
    const r = await sb.from("wms_conferencia_itens").insert({ conferencia_id: conf.id, endereco_id: endId, codigo_produto: n.sku.trim(), lote: n.lote.trim(), descricao: p?.d ?? null, unidade: p?.u ?? null, listado: false, resultado: "NAO_LISTADO", qtd_encontrada: qtd, conferido_em: new Date().toISOString(), conferido_por: (await sb.auth.getUser()).data.user?.id });
    if (r.error) return toast.error(r.error.message);
    // vazio que deixou de ser vazio
    const vz = itens.find((i) => i.endereco_id === endId && !i.codigo_produto && i.resultado === "VAZIO"); if (vz) await sb.from("wms_conferencia_itens").update({ resultado: null, conferido_em: null }).eq("id", vz.id);
    setNovo({ ...novo, [endId]: { sku: "", lote: "", qtd: "" } }); recarregar();
  }
  async function remover(i: Item) { const r = await sb.from("wms_conferencia_itens").delete().eq("id", i.id); if (r.error) return toast.error(r.error.message); recarregar(); }
  async function status(s: "CONCLUIDA" | "CANCELADA") {
    if (s === "CONCLUIDA" && feitos < listados.length && !confirm(`${listados.length - feitos} posição(ões) ainda sem conferência. Concluir mesmo assim?`)) return;
    if (s === "CANCELADA" && !confirm("Cancelar esta conferência?")) return;
    const r = await sb.from("wms_conferencias").update({ status: s, concluido_em: new Date().toISOString(), concluido_por: (await sb.auth.getUser()).data.user?.id }).eq("id", conf.id);
    if (r.error) return toast.error(r.error.message); toast.success(s === "CONCLUIDA" ? "Conferência concluída." : "Conferência cancelada."); onMudou();
  }
  /** Corrige o WMS com a posição encontrada: o lote passa a ficar no endereço onde foi achado (última posição). */
  async function corrigir(i: Item) {
    const destino = i.resultado === "OUTRO_ENDERECO" ? endPorId.get(i.endereco_encontrado_id ?? "") : endPorId.get(i.endereco_id);
    const qtd = i.qtd_encontrada ?? i.qtd_sistema ?? saldos.find((s) => s.codigo_produto === i.codigo_produto && s.lote === i.lote)?.quantidade;
    if (!destino || !i.codigo_produto) return toast.error("Informe o endereço onde o produto foi encontrado.");
    if (qtd == null) return toast.error("Informe a quantidade encontrada para corrigir o WMS.");
    if (!confirm(`Registrar no WMS: ${i.codigo_produto} lote ${i.lote || "—"} com ${nf(qtd, 2)} no endereço ${destino.codigo}?`)) return;
    const r = await sb.rpc("wms_registrar_contagem", { p_almox: conf.almoxarifado, p_codigo: i.codigo_produto, p_lote: i.lote ?? "", p_endereco: destino.codigo, p_qtd: qtd, p_descricao: i.descricao, p_referencia: `Conferência de endereços #${conf.numero}` });
    if (r.error) return toast.error(r.error.message);
    await sb.from("wms_conferencia_itens").update({ corrigido_em: new Date().toISOString(), corrigido_por: (await sb.auth.getUser()).data.user?.id }).eq("id", i.id);
    toast.success(`WMS atualizado: ${i.codigo_produto} agora em ${destino.codigo}.`); recarregar(); onMudou();
  }

  async function exportar() {
    const XLSX = await import("xlsx");
    const linhas = grupos.flatMap(({ e, l }) => l.map((i) => ({
      "Endereço": e!.codigo, SKU: i.codigo_produto ?? "(vazio no sistema)", Produto: i.descricao ?? "", Lote: i.lote || "", ...(conf.as_cegas ? {} : { "Qtd sistema": i.qtd_sistema ?? "" }),
      "Está no local? (S/N)": i.resultado ? RES[i.resultado][0] : "", "Endereço encontrado": i.endereco_encontrado_id ? endPorId.get(i.endereco_encontrado_id)?.codigo ?? "" : "", "Qtd encontrada": i.qtd_encontrada ?? "", "Observação": i.observacao ?? "",
    })));
    const ws = XLSX.utils.json_to_sheet(linhas); ws["!cols"] = [{ wch: 10 }, { wch: 14 }, { wch: 40 }, { wch: 22 }, ...(conf.as_cegas ? [] : [{ wch: 11 }]), { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 28 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Conferência"); XLSX.writeFile(wb, `conferencia-enderecos-${conf.numero}.xlsx`);
  }
  function imprimir() {
    const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
    const corpo = grupos.map(({ e, l }) => `<h3>${esc(e!.codigo)}${e!.descricao ? ` · ${esc(e!.descricao)}` : ""}</h3><table><tr><th>SKU</th><th>Produto</th><th>Lote</th>${conf.as_cegas ? "" : "<th>Qtd</th>"}<th>Está?</th><th>Encontrado em</th><th>Qtd encontrada</th></tr>${
      l.map((i) => `<tr><td>${esc(i.codigo_produto ?? "(vazio)")}</td><td>${esc(i.descricao)}</td><td>${esc(i.lote)}</td>${conf.as_cegas ? "" : `<td>${esc(i.qtd_sistema ?? "")}</td>`}<td>☐ Sim ☐ Não</td><td></td><td></td></tr>`).join("")}</table>`).join("");
    const w = window.open("", "_blank"); if (!w) return toast.error("Libere pop-ups para imprimir.");
    w.document.write(`<html><head><title>Conferência de endereços #${conf.numero}</title><style>body{font:12px sans-serif;margin:16px}h1{font-size:16px}h3{margin:14px 0 4px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:4px;text-align:left}th{background:#eee}</style></head><body><h1>Conferência de endereços #${conf.numero} · ${esc(conf.almoxarifado)} · ${esc(conf.titulo)}</h1><p>Conferente: ____________________ &nbsp; Data: ___/___/_____</p>${corpo}</body></html>`);
    w.document.close(); w.focus(); w.print();
  }

  const mostrar = (i: Item) => filtro === "todos" || (filtro === "pendentes" ? i.listado && !i.resultado : divergente(i));
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={onVoltar}>← conferências</button>
        <b>#{conf.numero} · {conf.titulo}</b>{conf.as_cegas && <span className="text-xs text-muted-foreground">às cegas</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={imprimir}><Printer className="size-4" />Imprimir</Button>
          <Button size="sm" variant="outline" onClick={() => void exportar()}><Download className="size-4" />Excel</Button>
          {aberta && <Button size="sm" variant="outline" onClick={() => void status("CANCELADA")}>Cancelar</Button>}
          {aberta && <Button size="sm" onClick={() => void status("CONCLUIDA")}>Concluir conferência</Button>}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2">
        <span><b>{feitos}</b> de {listados.length} posição(ões) conferida(s)</span>
        <span className="text-emerald-700">{itens.filter((i) => i.resultado === "OK" || i.resultado === "VAZIO").length} certa(s)</span>
        <span className="text-red-700">{divs.length} divergência(s)</span>
        <span className="ml-auto flex gap-1">{(["todos", "pendentes", "divergentes"] as const).map((f) => <button key={f} type="button" onClick={() => setFiltro(f)} className={`rounded px-2 py-0.5 text-xs font-semibold ${filtro === f ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{f === "todos" ? "Todos" : f === "pendentes" ? "Pendentes" : "Divergências"}</button>)}</span>
      </div>
      {q.isLoading ? <p className="text-muted-foreground">Carregando…</p> : grupos.map(({ e, l }) => {
        const vis = l.filter(mostrar); if (!vis.length && filtro !== "todos") return null;
        return (
          <div key={e!.id} className="rounded-lg border">
            <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-1.5"><MapPin className="size-4 text-emerald-700" /><b>{e!.codigo}</b>{e!.descricao && <span className="text-xs text-muted-foreground">{e!.descricao}</span>}<span className="ml-auto text-xs text-muted-foreground">{l.filter((i) => i.codigo_produto).length} posição(ões)</span></div>
            <div className="divide-y">{vis.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <div className="min-w-[220px] flex-1">{i.codigo_produto ? <><span className="font-mono text-xs">{i.codigo_produto}</span> {i.descricao}<div className="text-xs text-muted-foreground">lote <span className="font-mono">{i.lote || "—"}</span>{!conf.as_cegas && i.listado && (() => { const agora = saldoAgora.get(`${i.endereco_id}|${i.codigo_produto}|${i.lote ?? ""}`); return <> · saldo atual <b>{agora == null ? "0 (saiu do endereço)" : `${nf(agora, 2)} ${i.unidade ?? ""}`}</b>{i.qtd_sistema != null && agora !== i.qtd_sistema && <span className="text-amber-700"> (era {nf(i.qtd_sistema, 2)} ao gerar)</span>}</>; })()}{!i.listado && i.qtd_encontrada != null && <> · encontrado {nf(i.qtd_encontrada, 2)}</>}</div></>
                  : <span className="text-muted-foreground">Sem produtos no sistema neste endereço — confirme se está vazio.</span>}</div>
                {i.resultado && <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${RES[i.resultado][1]}`}>{RES[i.resultado][0]}{i.resultado === "OUTRO_ENDERECO" && i.endereco_encontrado_id ? `: ${endPorId.get(i.endereco_encontrado_id)?.codigo ?? ""}` : ""}</span>}
                {i.corrigido_em && <span className="text-[11px] font-semibold text-emerald-700">WMS corrigido</span>}
                {aberta && i.listado && (i.codigo_produto ? <div className="flex flex-wrap items-center gap-1">
                  <Button size="sm" variant={i.resultado === "OK" ? "default" : "outline"} className="h-7" onClick={() => void marcar(i, i.resultado === "OK" ? null : "OK")}><CheckCircle2 className="size-3.5" />Está aqui</Button>
                  <Button size="sm" variant={i.resultado === "AUSENTE" ? "default" : "outline"} className="h-7" onClick={() => void marcar(i, i.resultado === "AUSENTE" ? null : "AUSENTE")}><XCircle className="size-3.5" />Não está</Button>
                  <select className="h-7 rounded-md border bg-background px-1 text-xs" value={i.resultado === "OUTRO_ENDERECO" ? i.endereco_encontrado_id ?? "" : ""}
                    onChange={(ev) => void (ev.target.value ? marcar(i, "OUTRO_ENDERECO", { endereco_encontrado_id: ev.target.value }) : marcar(i, null))}>
                    <option value="">Em outro endereço…</option>{ends.filter((x) => x.ativo && x.id !== i.endereco_id).sort(ordemEnd).map((x) => <option key={x.id} value={x.id}>{x.codigo}</option>)}
                  </select>
                </div> : <Button size="sm" variant={i.resultado === "VAZIO" ? "default" : "outline"} className="h-7" onClick={() => void marcar(i, i.resultado === "VAZIO" ? null : "VAZIO")}><CheckCircle2 className="size-3.5" />Está vazio</Button>)}
                {aberta && !i.listado && <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => void remover(i)}>remover</button>}
                {gestao && !i.corrigido_em && (i.resultado === "OUTRO_ENDERECO" || i.resultado === "NAO_LISTADO") && <Button size="sm" variant="secondary" className="h-7" onClick={() => void corrigir(i)}>Corrigir no WMS</Button>}
              </div>))}</div>
            {aberta && <div className="flex flex-wrap items-center gap-1 border-t bg-muted/20 px-3 py-1.5 text-xs">
              <Plus className="size-3.5 text-muted-foreground" /><span className="text-muted-foreground">Encontrado aqui e fora da lista:</span>
              <input className="h-7 w-28 rounded border bg-background px-1 font-mono" placeholder="SKU" list="wms-conf-skus" value={novo[e!.id]?.sku ?? ""} onChange={(ev) => setNovo({ ...novo, [e!.id]: { ...(novo[e!.id] ?? { sku: "", lote: "", qtd: "" }), sku: ev.target.value } })} />
              <input className="h-7 w-36 rounded border bg-background px-1 font-mono" placeholder="Lote" value={novo[e!.id]?.lote ?? ""} onChange={(ev) => setNovo({ ...novo, [e!.id]: { ...(novo[e!.id] ?? { sku: "", lote: "", qtd: "" }), lote: ev.target.value } })} />
              <input className="h-7 w-20 rounded border bg-background px-1" placeholder="Qtd" inputMode="decimal" value={novo[e!.id]?.qtd ?? ""} onChange={(ev) => setNovo({ ...novo, [e!.id]: { ...(novo[e!.id] ?? { sku: "", lote: "", qtd: "" }), qtd: ev.target.value } })} />
              <Button size="sm" variant="outline" className="h-7" onClick={() => void adicionar(e!.id)}>Adicionar</Button>
            </div>}
          </div>);
      })}
      <datalist id="wms-conf-skus">{[...produtos.entries()].slice(0, 2000).map(([k, v]) => <option key={k} value={k}>{v.d ?? ""}</option>)}</datalist>
      {!aberta && divs.length > 0 && <p className="text-xs text-muted-foreground">“Não está”: o lote não foi achado no endereço — investigue (pode ter saído sem movimento). “Em outro endereço” e “Fora da lista”: a gestão usa “Corrigir no WMS” para gravar a posição encontrada.</p>}
    </div>
  );
}
