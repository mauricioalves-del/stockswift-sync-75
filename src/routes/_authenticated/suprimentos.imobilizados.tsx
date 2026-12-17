// Controle de Imobilizados (Suprimentos): máquinas e equipamentos fora do ERP — cadastro com foto, entrada/retirada,
// histórico de movimentos e inventário às cegas (a diferença contada vira ajuste ao finalizar).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, Camera, ClipboardCheck, Download, History, ImageOff, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CardKpi, Hero, dataBR, inputCls, nf, sb } from "@/components/logistica/ui";

export const Route = createFileRoute("/_authenticated/suprimentos/imobilizados")({
  component: ImobilizadosPage,
  head: () => ({ meta: [
    { title: "Imobilizados — Controle Operacional" },
    { name: "description", content: "Controle de máquinas e equipamentos imobilizados fora do ERP: cadastro com foto, entradas, retiradas e inventário." },
  ] }),
});

type Item = { id: string; codigo: string; descricao: string; fabricante: string | null; categoria: string | null; local: string | null; responsavel: string | null;
  numero_serie: string | null; estoque_min: number; qtd: number; data_entrada: string | null; observacao: string | null; foto_path: string | null; ativo: boolean; atualizado_em: string };
type Mov = { id: number; item_id: string; tipo: string; qtd: number; saldo_antes: number; saldo_depois: number; motivo: string | null; documento: string | null; usuario_nome: string | null; criado_em: string };
type Inv = { id: string; nome: string; status: string; criado_em: string; finalizado_em: string | null };
type InvItem = { inventario_id: string; item_id: string; qtd_sistema: number; qtd_contada: number | null; local_contado: string | null; observacao: string | null; contado_em: string | null };

const BUCKET = "imobilizados-fotos";
const TIPO: Record<string, [string, string]> = {
  CADASTRO: ["Cadastro", "bg-slate-100 text-slate-700"], ENTRADA: ["Entrada", "bg-emerald-100 text-emerald-800"], SAIDA: ["Retirada", "bg-red-100 text-red-800"],
  INVENTARIO: ["Inventário", "bg-sky-100 text-sky-800"], AJUSTE: ["Ajuste", "bg-amber-100 text-amber-800"],
};
const baixo = (i: Item) => Number(i.qtd) < Number(i.estoque_min);
const num = (t: string) => { const s = t.trim().replace(/\s/g, ""); if (!s) return null; const v = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return Number.isFinite(v) ? v : NaN; };
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const erro = (e: any) => toast.error(String(e?.message ?? e).replace(/^.*?ERROR:\s*/, ""));

/** Reduz a foto do celular (máx. 1600 px, JPEG) antes de enviar; se o navegador não conseguir ler, envia a original. */
async function prepararFoto(f: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(f); const lado = Math.max(bmp.width, bmp.height); const k = Math.min(1, 1600 / lado);
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, nao) => c.toBlob((b) => (b ? ok(b) : nao(new Error("foto"))), "image/jpeg", 0.82));
  } catch { return f; }
}
async function enviarFoto(itemId: string, f: File): Promise<string> {
  const b = await prepararFoto(f); const ext = b.type === "image/jpeg" ? "jpg" : (f.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${itemId}/${Date.now()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, b, { contentType: b.type || f.type || "image/jpeg", upsert: false });
  if (error) throw error; return path;
}

function ImobilizadosPage() {
  const qc = useQueryClient();
  const [aba, setAba] = useState<"itens" | "mov" | "inv">("itens");
  const q = useQuery({
    queryKey: ["imobilizados"],
    queryFn: async () => {
      const [i, m] = await Promise.all([
        sb.from("imob_itens").select("*").order("descricao"),
        sb.from("imob_movimentos").select("*").order("criado_em", { ascending: false }).limit(1000),
      ]);
      for (const x of [i, m]) if (x.error) throw x.error;
      return { itens: i.data as Item[], movs: m.data as Mov[] };
    },
  });
  const itens = q.data?.itens ?? []; const ativos = itens.filter((i) => i.ativo);
  // links assinados das fotos (válidos por 1 h)
  const fotosQ = useQuery({
    queryKey: ["imobilizados-fotos", itens.map((i) => i.foto_path).filter(Boolean).join("|")],
    enabled: itens.some((i) => i.foto_path),
    queryFn: async () => {
      const ps = itens.map((i) => i.foto_path).filter(Boolean) as string[];
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(ps, 3600);
      return Object.fromEntries((data ?? []).filter((d: any) => d.signedUrl).map((d: any) => [d.path, d.signedUrl])) as Record<string, string>;
    },
    staleTime: 50 * 60_000,
  });
  const fotos = fotosQ.data ?? {};
  const recarregar = () => qc.invalidateQueries({ queryKey: ["imobilizados"] });

  const kUn = ativos.reduce((s, i) => s + Number(i.qtd), 0);
  return (
    <div className="space-y-4 p-4">
      <Hero titulo="Imobilizados" sub="Máquinas e equipamentos fora do ERP: cadastro com foto, entradas, retiradas, histórico e inventário.">
        <Button size="sm" variant="secondary" onClick={() => exportar(itens, q.data?.movs ?? [])} disabled={!itens.length}><Download className="size-4" />Exportar Excel</Button>
      </Hero>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <CardKpi t="Itens ativos" v={nf(ativos.length)} sub={`${nf(itens.length - ativos.length)} inativo(s)`} borda="border-l-slate-500" />
        <CardKpi t="Unidades em estoque" v={nf(kUn, 2)} borda="border-l-emerald-500" />
        <CardKpi t="Abaixo do mínimo" v={nf(ativos.filter(baixo).length)} sub="estoque baixo" borda="border-l-red-500" tom={ativos.some(baixo) ? "text-red-700" : ""} />
        <CardKpi t="Sem foto" v={nf(ativos.filter((i) => !i.foto_path).length)} sub="cadastre a foto de controle" borda="border-l-amber-500" />
      </div>
      <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1 text-sm">
        {([["itens", "Itens"], ["mov", "Movimentações"], ["inv", "Inventário"]] as const).map(([k, l]) =>
          <button key={k} type="button" onClick={() => setAba(k)} className={`rounded-md px-3 py-1.5 font-semibold ${aba === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{l}</button>)}
      </div>
      {q.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Carregando…</p>
        : q.error ? <p className="p-6 text-center text-sm text-red-700">{String((q.error as any).message ?? q.error)}</p>
        : aba === "itens" ? <Itens itens={itens} movs={q.data!.movs} fotos={fotos} onOk={recarregar} />
        : aba === "mov" ? <Movimentacoes itens={itens} movs={q.data!.movs} />
        : <Inventario itens={itens} fotos={fotos} onOk={recarregar} />}
    </div>
  );
}

/* ---------------------------------------------------------------- itens */
function Itens({ itens, movs, fotos, onOk }: { itens: Item[]; movs: Mov[]; fotos: Record<string, string>; onOk: () => void }) {
  const [busca, setBusca] = useState(""); const [filtro, setFiltro] = useState<"ativos" | "baixo" | "semfoto" | "inativos">("ativos");
  const [editar, setEditar] = useState<Item | "novo" | null>(null);
  const [mov, setMov] = useState<{ item: Item; tipo: "ENTRADA" | "SAIDA" } | null>(null);
  const [hist, setHist] = useState<Item | null>(null); const [foto, setFoto] = useState<string | null>(null);
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return itens.filter((i) => (filtro === "inativos" ? !i.ativo : i.ativo) && (filtro !== "baixo" || baixo(i)) && (filtro !== "semfoto" || !i.foto_path)
      && (!t || `${i.codigo} ${i.descricao} ${i.fabricante ?? ""} ${i.local ?? ""} ${i.numero_serie ?? ""} ${i.responsavel ?? ""}`.toLowerCase().includes(t)));
  }, [itens, busca, filtro]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><input className={`${inputCls} mt-0 pl-8`} placeholder="Buscar descrição, código, fabricante, local…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <select className={`${inputCls} mt-0 w-auto`} value={filtro} onChange={(e) => setFiltro(e.target.value as any)}>
          <option value="ativos">Ativos</option><option value="baixo">Estoque baixo</option><option value="semfoto">Sem foto</option><option value="inativos">Inativos</option>
        </select>
        <Button size="sm" onClick={() => setEditar("novo")}><Plus className="size-4" />Novo item</Button>
      </div>
      {lista.length === 0 ? <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">Nenhum item.</p> : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {lista.map((i) => {
            const url = i.foto_path ? fotos[i.foto_path] : null; const b = baixo(i);
            return (
              <article key={i.id} className={`flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm ${b ? "border-red-300" : ""}`}>
                <div className="flex gap-3 p-3">
                  <button type="button" className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted" onClick={() => (url ? setFoto(url) : setEditar(i))} title={url ? "Ampliar foto" : "Cadastrar foto"}>
                    {url ? <img src={url} alt={i.descricao} className="size-full object-cover" loading="lazy" /> : <span className="flex flex-col items-center gap-1 text-[10px] text-muted-foreground"><ImageOff className="size-5" />sem foto</span>}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold leading-tight">{i.descricao}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">{i.codigo}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{i.fabricante || "Fabricante não informado"}{i.local ? ` · ${i.local}` : ""}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-md bg-muted px-2 py-0.5">Qtde <b className="text-foreground">{nf(i.qtd, 2)}</b></span>
                      <span className="rounded-md bg-muted px-2 py-0.5">Mín. <b className="text-foreground">{nf(i.estoque_min, 2)}</b></span>
                      <span className={`rounded-md px-2 py-0.5 font-semibold ${b ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"}`}>Estoque baixo: {b ? "SIM" : "NÃO"}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground">Entrada {dataBR(i.data_entrada)}{i.responsavel ? ` · resp. ${i.responsavel}` : ""}</div>
                  </div>
                </div>
                <div className="mt-auto grid grid-cols-4 border-t text-xs">
                  <button type="button" disabled={!i.ativo} className="flex items-center justify-center gap-1 py-2 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-40" onClick={() => setMov({ item: i, tipo: "ENTRADA" })}><ArrowDownToLine className="size-4" />Entrada</button>
                  <button type="button" disabled={!i.ativo || Number(i.qtd) <= 0} className="flex items-center justify-center gap-1 border-l py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40" onClick={() => setMov({ item: i, tipo: "SAIDA" })}><ArrowUpFromLine className="size-4" />Retirar</button>
                  <button type="button" className="flex items-center justify-center gap-1 border-l py-2 font-semibold hover:bg-muted" onClick={() => setEditar(i)}><Pencil className="size-4" />Editar</button>
                  <button type="button" className="flex items-center justify-center gap-1 border-l py-2 font-semibold hover:bg-muted" onClick={() => setHist(i)}><History className="size-4" />Histórico</button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editar && <EditarItem item={editar === "novo" ? null : editar} fotoUrl={editar !== "novo" && editar.foto_path ? fotos[editar.foto_path] : null} onFechar={() => setEditar(null)} onOk={() => { setEditar(null); onOk(); }} />}
      {mov && <Movimentar item={mov.item} tipo={mov.tipo} onFechar={() => setMov(null)} onOk={() => { setMov(null); onOk(); }} />}
      {hist && <Dialog open onOpenChange={(o) => !o && setHist(null)}>
        <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Histórico · {hist.descricao}</DialogTitle><DialogDescription>{hist.codigo} · saldo atual {nf(hist.qtd, 2)}</DialogDescription></DialogHeader>
          <TabelaMov movs={movs.filter((m) => m.item_id === hist.id)} itens={[]} /></DialogContent></Dialog>}
      {foto && <Dialog open onOpenChange={(o) => !o && setFoto(null)}><DialogContent className="max-w-3xl p-2"><DialogHeader className="sr-only"><DialogTitle>Foto</DialogTitle></DialogHeader><img src={foto} alt="Foto do imobilizado" className="max-h-[80vh] w-full rounded-lg object-contain" /></DialogContent></Dialog>}
    </div>
  );
}

function EditarItem({ item, fotoUrl, onFechar, onOk }: { item: Item | null; fotoUrl: string | null; onFechar: () => void; onOk: () => void }) {
  const [f, setF] = useState({
    codigo: item?.codigo ?? "", descricao: item?.descricao ?? "", fabricante: item?.fabricante ?? "", categoria: item?.categoria ?? "", local: item?.local ?? "",
    responsavel: item?.responsavel ?? "", numero_serie: item?.numero_serie ?? "", estoque_min: item ? String(item.estoque_min).replace(".", ",") : "1",
    qtd: "1", data_entrada: item?.data_entrada ?? new Date().toISOString().slice(0, 10), observacao: item?.observacao ?? "", ativo: item?.ativo ?? true,
  });
  const [arq, setArq] = useState<File | null>(null); const [previa, setPrevia] = useState<string | null>(null); const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (!arq) { setPrevia(null); return; } const u = URL.createObjectURL(arq); setPrevia(u); return () => URL.revokeObjectURL(u); }, [arq]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function salvar() {
    const min = num(f.estoque_min) ?? 0; const qtd = num(f.qtd) ?? 0;
    if (!f.codigo.trim() || !f.descricao.trim()) return toast.error("Informe código e descrição.");
    if (!Number.isFinite(min) || min < 0) return toast.error("Estoque mínimo inválido.");
    if (!item && (!Number.isFinite(qtd) || qtd < 0)) return toast.error("Quantidade inicial inválida.");
    setSalvando(true);
    try {
      const dados = { codigo: f.codigo.trim().toUpperCase(), descricao: f.descricao.trim(), fabricante: f.fabricante.trim() || null, categoria: f.categoria.trim() || null,
        local: f.local.trim() || null, responsavel: f.responsavel.trim() || null, numero_serie: f.numero_serie.trim() || null, estoque_min: min,
        data_entrada: f.data_entrada || null, observacao: f.observacao.trim() || null, ativo: f.ativo };
      let id = item?.id;
      if (item) { const r = await sb.from("imob_itens").update(dados).eq("id", item.id); if (r.error) throw r.error; }
      else {
        const r = await sb.from("imob_itens").insert({ ...dados, qtd: 0 }).select("id").single(); if (r.error) throw r.error; id = r.data.id;
        if (qtd > 0) { const c = await sb.rpc("imob_cadastrar_qtd", { p_item: id, p_qtd: qtd }); if (c.error) throw c.error; }
      }
      if (arq && id) { const p = await enviarFoto(id, arq); const r = await sb.from("imob_itens").update({ foto_path: p }).eq("id", id); if (r.error) throw r.error; }
      toast.success(item ? "Item atualizado." : "Item cadastrado."); onOk();
    } catch (e: any) { erro(/duplicate|unique/i.test(String(e?.message)) ? new Error("Já existe um item com esse código.") : e); } finally { setSalvando(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{item ? "Editar imobilizado" : "Novo imobilizado"}</DialogTitle>
          <DialogDescription>{item ? "A quantidade muda só por entrada, retirada ou inventário (fica no histórico)." : "Cadastre a máquina ou equipamento e a foto de controle."}</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
          <div>
            <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-muted">
              {previa || fotoUrl ? <img src={previa ?? fotoUrl!} alt="Foto" className="size-full object-cover" /> : <ImageOff className="size-8 text-muted-foreground" />}
            </div>
            <label className="mt-2 flex cursor-pointer items-center justify-center gap-1 rounded-md border bg-background py-2 text-xs font-semibold hover:bg-muted">
              <Camera className="size-4" />{previa || fotoUrl ? "Trocar foto" : "Tirar / enviar foto"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setArq(e.target.files?.[0] ?? null)} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2 text-[11px] font-semibold text-muted-foreground">Descrição*<input className={inputCls} value={f.descricao} onChange={set("descricao")} /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Código*<input className={`${inputCls} font-mono`} value={f.codigo} onChange={set("codigo")} /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Fabricante<input className={inputCls} value={f.fabricante} onChange={set("fabricante")} /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Nº de série / lote<input className={inputCls} value={f.numero_serie} onChange={set("numero_serie")} /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Categoria<input className={inputCls} value={f.categoria} onChange={set("categoria")} placeholder="ex.: Produção, Cozinha" /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Local<input className={inputCls} value={f.local} onChange={set("local")} placeholder="ex.: Fábrica · Linha 1" /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Responsável<input className={inputCls} value={f.responsavel} onChange={set("responsavel")} /></label>
            <label className="text-[11px] font-semibold text-muted-foreground">Estoque mínimo<input className={inputCls} inputMode="decimal" value={f.estoque_min} onChange={set("estoque_min")} /></label>
            {item ? <div className="text-[11px] font-semibold text-muted-foreground">Quantidade<div className="mt-1 flex h-9 items-center rounded-md border bg-muted px-2 text-sm text-foreground">{nf(item.qtd, 2)}</div></div>
              : <label className="text-[11px] font-semibold text-muted-foreground">Quantidade inicial<input className={inputCls} inputMode="decimal" value={f.qtd} onChange={set("qtd")} /></label>}
            <label className="text-[11px] font-semibold text-muted-foreground">Data de entrada<input type="date" className={inputCls} value={f.data_entrada ?? ""} onChange={set("data_entrada")} /></label>
            {item && <label className="flex items-end gap-2 pb-2 text-xs"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />Item ativo</label>}
            <label className="col-span-2 text-[11px] font-semibold text-muted-foreground">Observação<textarea className={`${inputCls} h-16 py-1`} value={f.observacao} onChange={set("observacao")} /></label>
          </div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Movimentar({ item, tipo, onFechar, onOk }: { item: Item; tipo: "ENTRADA" | "SAIDA"; onFechar: () => void; onOk: () => void }) {
  const [qtd, setQtd] = useState("1"); const [motivo, setMotivo] = useState(""); const [doc, setDoc] = useState(""); const [salvando, setSalvando] = useState(false);
  const v = num(qtd); const ent = tipo === "ENTRADA"; const depois = v != null && Number.isFinite(v) ? Number(item.qtd) + (ent ? v : -v) : null;
  async function salvar() {
    if (v == null || !Number.isFinite(v) || v <= 0) return toast.error("Informe a quantidade.");
    if (!ent && !motivo.trim()) return toast.error("Informe o motivo ou destino da retirada.");
    setSalvando(true);
    const r = await sb.rpc("imob_movimentar", { p_item: item.id, p_tipo: tipo, p_qtd: v, p_motivo: motivo, p_documento: doc });
    setSalvando(false);
    if (r.error) return erro(r.error);
    toast.success(`${ent ? "Entrada" : "Retirada"} registrada: saldo ${nf(r.data, 2)}.`); onOk();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{ent ? "Adicionar ao estoque" : "Retirar do estoque"}</DialogTitle><DialogDescription>{item.descricao} · {item.codigo} · saldo atual {nf(item.qtd, 2)}</DialogDescription></DialogHeader>
        <div className="grid gap-2">
          <label className="text-[11px] font-semibold text-muted-foreground">Quantidade<input autoFocus className={inputCls} inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /></label>
          <label className="text-[11px] font-semibold text-muted-foreground">{ent ? "Origem / motivo" : "Motivo / destino*"}<input className={inputCls} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={ent ? "ex.: compra, devolução de manutenção" : "ex.: enviado para manutenção, transferido para loja"} /></label>
          <label className="text-[11px] font-semibold text-muted-foreground">Documento (opcional)<input className={inputCls} value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="NF, OS, termo de responsabilidade…" /></label>
          {depois != null && <p className={`text-sm ${depois < 0 ? "text-red-700" : depois < Number(item.estoque_min) ? "text-amber-700" : "text-muted-foreground"}`}>Saldo depois: <b>{nf(depois, 2)}</b>{depois < 0 ? " — maior que o saldo" : depois < Number(item.estoque_min) ? " — abaixo do mínimo" : ""}</p>}
        </div>
        <DialogFooter><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando || (depois != null && depois < 0)} className={ent ? "" : "bg-red-700 hover:bg-red-800"}>{salvando ? "Salvando…" : ent ? "Registrar entrada" : "Registrar retirada"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------ movimentações */
function TabelaMov({ movs, itens }: { movs: Mov[]; itens: Item[] }) {
  const porId = new Map(itens.map((i) => [i.id, i]));
  if (!movs.length) return <p className="p-4 text-center text-sm text-muted-foreground">Sem movimentações.</p>;
  return (
    <div className="max-h-[60vh] overflow-auto rounded-lg border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr>
          <th className="p-2">Data</th>{itens.length > 0 && <th className="p-2">Item</th>}<th className="p-2">Tipo</th><th className="p-2 text-right">Qtde</th><th className="p-2 text-right">Saldo</th><th className="p-2">Motivo / documento</th><th className="p-2">Usuário</th></tr></thead>
        <tbody>{movs.map((m) => { const i = porId.get(m.item_id); const [rot, cor] = TIPO[m.tipo] ?? [m.tipo, "bg-muted"]; return (
          <tr key={m.id} className="border-t">
            <td className="whitespace-nowrap p-2 tabular-nums">{quando(m.criado_em)}</td>
            {itens.length > 0 && <td className="p-2"><div className="font-medium">{i?.descricao ?? "—"}</div><div className="font-mono text-[10px] text-muted-foreground">{i?.codigo}</div></td>}
            <td className="p-2"><span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${cor}`}>{rot}</span></td>
            <td className={`p-2 text-right font-semibold tabular-nums ${m.qtd < 0 ? "text-red-700" : "text-emerald-700"}`}>{m.qtd > 0 ? "+" : ""}{nf(m.qtd, 2)}</td>
            <td className="p-2 text-right tabular-nums">{nf(m.saldo_antes, 2)} → <b>{nf(m.saldo_depois, 2)}</b></td>
            <td className="p-2">{m.motivo ?? "—"}{m.documento ? <span className="text-muted-foreground"> · {m.documento}</span> : ""}</td>
            <td className="p-2 text-muted-foreground">{m.usuario_nome ?? "—"}</td>
          </tr>); })}</tbody>
      </table>
    </div>
  );
}
function Movimentacoes({ itens, movs }: { itens: Item[]; movs: Mov[] }) {
  const [tipo, setTipo] = useState(""); const [busca, setBusca] = useState("");
  const porId = new Map(itens.map((i) => [i.id, i])); const t = busca.trim().toLowerCase();
  const lista = movs.filter((m) => (!tipo || m.tipo === tipo) && (!t || `${porId.get(m.item_id)?.descricao ?? ""} ${porId.get(m.item_id)?.codigo ?? ""} ${m.motivo ?? ""} ${m.documento ?? ""} ${m.usuario_nome ?? ""}`.toLowerCase().includes(t)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><input className={`${inputCls} mt-0 pl-8`} placeholder="Buscar item, motivo, documento ou usuário" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <select className={`${inputCls} mt-0 w-auto`} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPO).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <TabelaMov movs={lista} itens={itens} />
    </div>
  );
}

/* --------------------------------------------------------------- inventário */
function Inventario({ itens, fotos, onOk }: { itens: Item[]; fotos: Record<string, string>; onOk: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["imobilizados-inv"],
    queryFn: async () => {
      const r = await sb.from("imob_inventarios").select("*").order("criado_em", { ascending: false }).limit(30); if (r.error) throw r.error;
      const invs = r.data as Inv[]; const aberto = invs.find((i) => i.status === "ABERTO") ?? null;
      let linhas: InvItem[] = [];
      if (aberto) { const l = await sb.from("imob_inventario_itens").select("*").eq("inventario_id", aberto.id); if (l.error) throw l.error; linhas = l.data as InvItem[]; }
      return { invs, aberto, linhas };
    },
  });
  const [nome, setNome] = useState(""); const [val, setVal] = useState<Record<string, string>>({}); const [loc, setLoc] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState(false); const [confirmar, setConfirmar] = useState(false);
  const reload = () => qc.invalidateQueries({ queryKey: ["imobilizados-inv"] });
  const porId = new Map(itens.map((i) => [i.id, i]));
  if (q.isLoading) return <p className="p-6 text-center text-sm text-muted-foreground">Carregando…</p>;
  const aberto = q.data?.aberto; const linhas = (q.data?.linhas ?? []).slice().sort((a, b) => (porId.get(a.item_id)?.descricao ?? "").localeCompare(porId.get(b.item_id)?.descricao ?? ""));
  const contados = linhas.filter((l) => l.qtd_contada != null).length;

  async function abrir() {
    setOcupado(true); const r = await sb.rpc("imob_inventario_abrir", { p_nome: nome }); setOcupado(false);
    if (r.error) return erro(r.error); toast.success("Inventário aberto: conte cada item."); setNome(""); reload();
  }
  async function contar(l: InvItem) {
    const t = val[l.item_id]; if (t === undefined && loc[l.item_id] === undefined) return;
    const v = t === undefined ? l.qtd_contada : num(t);
    if (v != null && (!Number.isFinite(v) || v < 0)) return toast.error("Quantidade inválida.");
    const r = await sb.rpc("imob_inventario_contar", { p_inv: aberto!.id, p_item: l.item_id, p_qtd: v, p_local: loc[l.item_id] ?? l.local_contado ?? null, p_obs: l.observacao });
    if (r.error) return erro(r.error);
    setVal((s) => { const n = { ...s }; delete n[l.item_id]; return n; }); setLoc((s) => { const n = { ...s }; delete n[l.item_id]; return n; }); reload();
  }
  async function finalizar() {
    setOcupado(true); const r = await sb.rpc("imob_inventario_finalizar", { p_inv: aberto!.id }); setOcupado(false); setConfirmar(false);
    if (r.error) return erro(r.error); toast.success(`Inventário finalizado: ${r.data} ajuste(s) de quantidade.`); reload(); onOk();
  }
  async function cancelar() {
    if (!window.confirm("Cancelar o inventário aberto? As contagens não serão aplicadas.")) return;
    const r = await sb.rpc("imob_inventario_cancelar", { p_inv: aberto!.id }); if (r.error) return erro(r.error); reload();
  }
  return (
    <div className="space-y-3">
      {!aberto ? (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
          <label className="min-w-[240px] flex-1 text-[11px] font-semibold text-muted-foreground">Novo inventário<input className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} placeholder={`Inventário de imobilizados ${new Date().toLocaleDateString("pt-BR")}`} /></label>
          <Button onClick={() => void abrir()} disabled={ocupado}><ClipboardCheck className="size-4" />Abrir inventário</Button>
          <p className="w-full text-[11px] text-muted-foreground">A contagem é às cegas: o saldo do sistema só aparece no resultado. Ao finalizar, cada diferença vira um ajuste no histórico do item.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3">
            <div><div className="font-semibold">{aberto.nome}</div><div className="text-xs text-muted-foreground">aberto em {quando(aberto.criado_em)} · {contados} de {linhas.length} itens contados</div></div>
            <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void cancelar()}>Cancelar inventário</Button><Button size="sm" onClick={() => setConfirmar(true)} disabled={!contados}>Finalizar e ajustar</Button></div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {linhas.map((l) => { const i = porId.get(l.item_id); const url = i?.foto_path ? fotos[i.foto_path] : null; return (
              <div key={l.item_id} className={`flex gap-3 rounded-xl border bg-card p-3 ${l.qtd_contada != null ? "border-emerald-300" : ""}`}>
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted">{url ? <img src={url} alt="" className="size-full object-cover" loading="lazy" /> : <ImageOff className="size-5 text-muted-foreground" />}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-tight">{i?.descricao ?? "Item"}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{i?.codigo}{i?.fabricante ? ` · ${i.fabricante}` : ""}</div>
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="text-[10px] font-semibold uppercase text-muted-foreground">Qtde contada<input className={`${inputCls} w-24`} inputMode="decimal" placeholder="Qtd" value={val[l.item_id] ?? (l.qtd_contada != null ? String(l.qtd_contada).replace(".", ",") : "")} onChange={(e) => setVal({ ...val, [l.item_id]: e.target.value })} onBlur={() => void contar(l)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
                    <label className="min-w-[140px] flex-1 text-[10px] font-semibold uppercase text-muted-foreground">Local encontrado<input className={inputCls} placeholder={i?.local ?? "ex.: Fábrica"} value={loc[l.item_id] ?? l.local_contado ?? ""} onChange={(e) => setLoc({ ...loc, [l.item_id]: e.target.value })} onBlur={() => void contar(l)} /></label>
                    {l.qtd_contada != null && <span className="pb-2 text-[11px] font-semibold text-emerald-700">✓ contado</span>}
                  </div>
                </div>
              </div>); })}
          </div>
        </div>
      )}
      <Historico invs={(q.data?.invs ?? []).filter((x) => x.status !== "ABERTO")} itens={itens} />
      {confirmar && aberto && <Dialog open onOpenChange={(o) => !o && setConfirmar(false)}>
        <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Finalizar inventário</DialogTitle><DialogDescription>{contados} de {linhas.length} itens contados. Itens não contados ficam com a quantidade atual.</DialogDescription></DialogHeader>
          <Resultado linhas={linhas} itens={itens} />
          <DialogFooter><Button variant="outline" onClick={() => setConfirmar(false)}>Voltar</Button><Button onClick={() => void finalizar()} disabled={ocupado}>{ocupado ? "Finalizando…" : "Aplicar ajustes e finalizar"}</Button></DialogFooter>
        </DialogContent></Dialog>}
    </div>
  );
}
function Resultado({ linhas, itens }: { linhas: InvItem[]; itens: Item[] }) {
  const porId = new Map(itens.map((i) => [i.id, i]));
  return (
    <div className="max-h-[55vh] overflow-auto rounded-lg border">
      <table className="w-full text-xs"><thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Item</th><th className="p-2 text-right">Sistema</th><th className="p-2 text-right">Contado</th><th className="p-2 text-right">Diferença</th></tr></thead>
        <tbody>{linhas.map((l) => { const i = porId.get(l.item_id); const d = l.qtd_contada == null ? null : Number(l.qtd_contada) - Number(i?.qtd ?? l.qtd_sistema); return (
          <tr key={l.item_id} className="border-t"><td className="p-2"><div className="font-medium">{i?.descricao}</div><div className="font-mono text-[10px] text-muted-foreground">{i?.codigo}</div></td>
            <td className="p-2 text-right tabular-nums">{nf(i?.qtd ?? l.qtd_sistema, 2)}</td><td className="p-2 text-right tabular-nums">{l.qtd_contada == null ? <span className="text-muted-foreground">não contado</span> : nf(l.qtd_contada, 2)}</td>
            <td className={`p-2 text-right font-semibold tabular-nums ${d == null || d === 0 ? "text-muted-foreground" : d < 0 ? "text-red-700" : "text-emerald-700"}`}>{d == null ? "—" : d === 0 ? "ok" : `${d > 0 ? "+" : ""}${nf(d, 2)}`}</td></tr>); })}</tbody></table>
    </div>
  );
}
function Historico({ invs, itens }: { invs: Inv[]; itens: Item[] }) {
  const [ver, setVer] = useState<Inv | null>(null);
  const q = useQuery({ queryKey: ["imobilizados-inv-itens", ver?.id], enabled: !!ver, queryFn: async () => { const r = await sb.from("imob_inventario_itens").select("*").eq("inventario_id", ver!.id); if (r.error) throw r.error; return r.data as InvItem[]; } });
  if (!invs.length) return null;
  return (
    <div className="rounded-xl border bg-card p-3">
      <div className="mb-2 text-sm font-semibold">Inventários anteriores</div>
      <div className="divide-y text-sm">{invs.map((x) => <button key={x.id} type="button" className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-muted/50" onClick={() => setVer(x)}>
        <span>{x.nome}</span><span className="text-xs text-muted-foreground">{x.status === "FINALIZADO" ? `finalizado ${quando(x.finalizado_em!)}` : "cancelado"}</span></button>)}</div>
      {ver && <Dialog open onOpenChange={(o) => !o && setVer(null)}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{ver.nome}</DialogTitle><DialogDescription>{ver.status === "FINALIZADO" ? "Contado × sistema no momento da abertura." : "Inventário cancelado."}</DialogDescription></DialogHeader>
        {q.data ? <ResultadoFechado linhas={q.data} itens={itens} /> : <p className="p-4 text-center text-sm text-muted-foreground">Carregando…</p>}</DialogContent></Dialog>}
    </div>
  );
}
function ResultadoFechado({ linhas, itens }: { linhas: InvItem[]; itens: Item[] }) {
  const porId = new Map(itens.map((i) => [i.id, i]));
  return (
    <div className="max-h-[55vh] overflow-auto rounded-lg border">
      <table className="w-full text-xs"><thead className="sticky top-0 bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Item</th><th className="p-2 text-right">Sistema</th><th className="p-2 text-right">Contado</th><th className="p-2">Local</th></tr></thead>
        <tbody>{linhas.map((l) => { const i = porId.get(l.item_id); const d = l.qtd_contada == null ? null : Number(l.qtd_contada) - Number(l.qtd_sistema); return (
          <tr key={l.item_id} className="border-t"><td className="p-2"><div className="font-medium">{i?.descricao}</div><div className="font-mono text-[10px] text-muted-foreground">{i?.codigo}</div></td>
            <td className="p-2 text-right tabular-nums">{nf(l.qtd_sistema, 2)}</td>
            <td className={`p-2 text-right tabular-nums ${d ? (d < 0 ? "font-semibold text-red-700" : "font-semibold text-emerald-700") : ""}`}>{l.qtd_contada == null ? "não contado" : nf(l.qtd_contada, 2)}</td>
            <td className="p-2">{l.local_contado ?? "—"}</td></tr>); })}</tbody></table>
    </div>
  );
}

/* ------------------------------------------------------------------ Excel */
async function exportar(itens: Item[], movs: Mov[]) {
  const XLSX = await import("xlsx");
  const porId = new Map(itens.map((i) => [i.id, i]));
  const wb = XLSX.utils.book_new();
  const a = XLSX.utils.json_to_sheet(itens.map((i) => ({ "DESCRIÇÃO": i.descricao, FABRICANTE: i.fabricante ?? "N/A", "CÓDIGO": i.codigo, "STK MIN": Number(i.estoque_min), QTDE: Number(i.qtd),
    "STK BAIXO": baixo(i) ? "SIM" : "NÃO", DATA: i.data_entrada ? dataBR(i.data_entrada) : "", LOCAL: i.local ?? "", "RESPONSÁVEL": i.responsavel ?? "", "Nº SÉRIE": i.numero_serie ?? "",
    CATEGORIA: i.categoria ?? "", SITUAÇÃO: i.ativo ? "Ativo" : "Inativo", FOTO: i.foto_path ? "Sim" : "Não", "OBSERVAÇÃO": i.observacao ?? "" })));
  a["!cols"] = [{ wch: 44 }, { wch: 26 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 11 }, { wch: 20 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 9 }, { wch: 6 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, a, "Imobilizados");
  const b = XLSX.utils.json_to_sheet(movs.map((m) => ({ DATA: quando(m.criado_em), "CÓDIGO": porId.get(m.item_id)?.codigo ?? "", "DESCRIÇÃO": porId.get(m.item_id)?.descricao ?? "", TIPO: TIPO[m.tipo]?.[0] ?? m.tipo,
    QTDE: Number(m.qtd), "SALDO ANTES": Number(m.saldo_antes), "SALDO DEPOIS": Number(m.saldo_depois), MOTIVO: m.motivo ?? "", DOCUMENTO: m.documento ?? "", "USUÁRIO": m.usuario_nome ?? "" })));
  b["!cols"] = [{ wch: 16 }, { wch: 16 }, { wch: 44 }, { wch: 11 }, { wch: 8 }, { wch: 11 }, { wch: 12 }, { wch: 36 }, { wch: 18 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, b, "Movimentações");
  XLSX.writeFile(wb, `imobilizados-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
