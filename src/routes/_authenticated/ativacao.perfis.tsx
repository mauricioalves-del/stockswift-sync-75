// Perfis de abastecimento dos eventos de ativação (P, M, G) sobre o catálogo aprovado (portfólio vigente do Abastecimento).
// A lista é única para os três perfis (portfólio + incluídos − removidos); a quantidade de cada perfil é digitada na
// tabela e gravada automaticamente. A importação por planilha continua disponível e substitui os perfis do arquivo.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { AlertTriangle, ArrowLeft, Check, Download, History, Loader2, Plus, RotateCcw, Save, Search, Tags, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Secao } from "@/components/abast-dash/comum";
import { useAtivPapeis } from "@/components/ativacao/papeis";
import {
  PERFIS, ROT_PERFIL, carregarCatalogo, chaveSku, lerQuantidade, montarCatalogoPerfis, portfolioVigente, prepararPerfis, r3,
  type AjusteCatalogo, type ClassePortfolioRow, type ItemPerfilRow, type LinhaCatalogo, type LinhaPerfil, type Perfil,
} from "@/lib/ativacao";

const sb = supabase as any;
export const Route = createFileRoute("/_authenticated/ativacao/perfis")({
  component: PerfisAtivacao,
  head: () => ({ meta: [{ title: "Perfis de Abastecimento · Ativação" }, { name: "description", content: "Catálogo aprovado com a quantidade padrão de cada perfil de evento de ativação (P, M, G)." }] }),
});
const un = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
const CLASSE: Record<string, string> = { LINHA: "Linha", MTO: "MTO", INOVACAO: "Inovação", DECOMPLEX: "Decomplex" };
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
type Dados = { portfolio: ClassePortfolioRow[]; ajustes: AjusteCatalogo[]; itens: ItemPerfilRow[]; historico: any[] };

function PerfisAtivacao() {
  const qc = useQueryClient(); const gestor = !!useAtivPapeis().data?.gestor;
  const [previa, setPrevia] = useState<{ arquivo: string; linhas: LinhaPerfil[] } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState(""); const [filtro, setFiltro] = useState<"todos" | "sem" | "com">("todos");
  const [novoSku, setNovoSku] = useState(""); const [verHist, setVerHist] = useState(false); const [verRem, setVerRem] = useState(false);
  const [remover, setRemover] = useState<string | null>(null);
  const arq = useRef<HTMLInputElement>(null);
  const chaveQ = ["ativ-perfis-catalogo"];
  const q = useQuery({
    queryKey: chaveQ,
    queryFn: async (): Promise<Dados> => {
      const [portfolio, ajustes, it, imp] = await Promise.all([
        fetchAll<ClassePortfolioRow>((f, t) => sb.from("abast_classificacoes_portfolio").select("sku, descricao, classe, vigencia, registrado_em").order("registrado_em", { ascending: false }).order("id").range(f, t)),
        sb.from("ativ_catalogo_ajustes").select("*").limit(5000),
        sb.from("ativ_perfis_itens").select("perfil, id_produto, descricao, unidade, quantidade").eq("ativo", true).limit(10000),
        sb.from("ativ_perfis_importacoes").select("*").order("importado_em", { ascending: false }).limit(50),
      ]);
      if (it.error) throw it.error;
      return { portfolio, ajustes: (ajustes.data ?? []) as AjusteCatalogo[], itens: (it.data ?? []) as ItemPerfilRow[], historico: imp.data ?? [] };
    },
  });
  const catQ = useQuery({ queryKey: ["ativ-catalogo"], queryFn: carregarCatalogo, staleTime: 600000 });
  const cat = useMemo(() => (q.data ? montarCatalogoPerfis({ portfolio: portfolioVigente(q.data.portfolio, hojeSP()), ajustes: q.data.ajustes, itens: q.data.itens, catalogo: catQ.data }) : null), [q.data, catQ.data]);
  const linhas = cat?.linhas ?? [];
  const totais = useMemo(() => Object.fromEntries(PERFIS.map((p) => [p, { itens: linhas.filter((l) => (l.qtd[p] ?? 0) > 0).length, un: r3(linhas.reduce((s, l) => s + (l.qtd[p] ?? 0), 0)) }])) as Record<Perfil, { itens: number; un: number }>, [linhas]);
  const termo = busca.trim().toLowerCase();
  const visiveis = linhas.filter((l) => (!termo || `${l.sku} ${l.descricao}`.toLowerCase().includes(termo))
    && (filtro === "todos" || (filtro === "sem" ? PERFIS.some((p) => !(l.qtd[p] ?? 0)) : PERFIS.some((p) => (l.qtd[p] ?? 0) > 0))));

  /** Atualiza o cache da tela sem recarregar tudo (as células continuam como o usuário deixou). */
  const patch = (f: (d: Dados) => Dados) => qc.setQueryData<Dados>(chaveQ, (d) => (d ? f(d) : d));

  async function salvarQtd(l: LinhaCatalogo, perfil: Perfil, qtd: number | null) {
    const { error } = await sb.rpc("ativ_definir_quantidade", { p_perfil: perfil, p_sku: l.sku, p_qtd: qtd, p_descricao: l.descricao || null, p_unidade: l.unidade });
    if (error) throw new Error(error.message);
    const k = chaveSku(l.sku);
    patch((d) => {
      const resto = d.itens.filter((i) => !(i.perfil === perfil && chaveSku(i.id_produto) === k));
      return { ...d, itens: qtd ? [...resto, { perfil, id_produto: l.sku, descricao: l.descricao, unidade: l.unidade, quantidade: qtd }] : resto };
    });
  }
  async function ajustar(sku: string, acao: "INCLUIDO" | "REMOVIDO", descricao: string | null, unidade: string | null) {
    const { error } = await sb.rpc("ativ_catalogo_ajustar", { p_sku: sku, p_acao: acao, p_descricao: descricao, p_unidade: unidade });
    if (error) { toast.error(error.message); return false; }
    await qc.invalidateQueries({ queryKey: chaveQ }); return true;
  }
  async function incluir() {
    const k = chaveSku(novoSku); if (!k) { toast.error("Informe o SKU."); return; }
    if (linhas.some((l) => chaveSku(l.sku) === k)) { toast.info("Este SKU já está na lista."); return; }
    const p = catQ.data?.get(k);
    if (await ajustar(p?.sku ?? novoSku.trim(), "INCLUIDO", p?.descricao ?? null, p?.unidade ?? null)) { toast.success(`${p?.descricao ?? novoSku.trim()} incluído na lista dos perfis.`); setNovoSku(""); }
  }

  async function ler(f: File) {
    try {
      const w = XLSX.read(await f.arrayBuffer(), { type: "array" }); const aba = w.Sheets[w.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: "", raw: false });
      if (!rows.length || rows.length > 5000) throw new Error("A planilha deve ter entre 1 e 5000 linhas.");
      const c = catQ.data ?? await carregarCatalogo();
      setPrevia({ arquivo: f.name, linhas: prepararPerfis(rows, c) });
    } catch (e: any) { toast.error(e?.message ?? "Não consegui ler a planilha"); }
  }
  async function enviar(arquivo: string, itens: { perfil: string; id_produto: string; descricao: string; unidade: string | null; quantidade: number }[]) {
    setSalvando(true);
    try {
      const { data, error } = await sb.rpc("ativ_importar_perfis", { p_arquivo: arquivo, p_itens: itens }); if (error) throw error;
      toast.success(`Perfil(is) ${(data?.perfis ?? []).join(", ")} atualizado(s): ${data?.linhas ?? itens.length} item(ns).`);
      await qc.invalidateQueries({ queryKey: chaveQ }); return true;
    } catch (e: any) { toast.error(e?.message ?? "Importação não aplicada"); return false; } finally { setSalvando(false); }
  }
  /** Modelo já preenchido com o catálogo: uma linha por perfil e SKU; quantidade em branco onde ainda não há. */
  function modelo() {
    const rows = linhas.flatMap((l) => PERFIS.map((p) => ({ Perfil: p, SKU: l.sku, Produto: l.descricao, Quantidade: l.qtd[p] ?? "", Unidade: l.unidade ?? "" })));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Perfil: "P", SKU: "05004058", Produto: "Exemplo — substitua", Quantidade: 10, Unidade: "UN" }], { header: ["Perfil", "SKU", "Produto", "Quantidade", "Unidade"] });
    ws["!cols"] = [{ wch: 8 }, { wch: 14 }, { wch: 55 }, { wch: 12 }, { wch: 10 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Perfis"); XLSX.writeFile(wb, "Modelo_Perfis_Ativacao.xlsx");
  }
  const erros = previa?.linhas.filter((l) => l.erros.length).length ?? 0;
  const perfisArquivo = previa ? [...new Set(previa.linhas.map((l) => l.perfil).filter((p) => PERFIS.includes(p as Perfil)))] : [];
  const prodNovo = catQ.data?.get(chaveSku(novoSku));

  return (
    <div className="w-full space-y-4">
      <Link to="/ativacao" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ArrowLeft className="size-3.5" />Eventos de Ativação</Link>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-slate-900 px-5 py-4 text-white">
        <div><h1 className="flex items-center gap-2 text-xl font-bold"><Tags className="size-5" />Perfis de abastecimento <span className="ml-1 text-sm font-normal text-slate-300">P · M · G</span></h1>
          <p className="mt-1 text-xs text-slate-300">Catálogo aprovado (portfólio vigente) com a quantidade padrão de cada perfil. O pedido do evento parte desta lista, desconta o saldo do almox rotativo e aceita itens manuais.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={modelo} disabled={!linhas.length} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"><Download className="size-3.5" />Baixar planilha</button>
          {gestor && <button type="button" onClick={() => arq.current?.click()} className="flex h-8 items-center gap-1 rounded-md bg-white px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100"><Upload className="size-3.5" />Importar planilha</button>}
          <input ref={arq} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void ler(f); e.target.value = ""; }} />
        </div>
      </div>

      {previa && <Secao letra="A" titulo={`Prévia da importação · ${previa.arquivo}`} acao={<button type="button" onClick={() => setPrevia(null)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><X className="size-3.5" />Descartar</button>}>
        <p className="mb-2 text-xs">{previa.linhas.length} linha(s) · perfis no arquivo: <b>{perfisArquivo.join(", ") || "—"}</b> · <span className={erros ? "font-semibold text-red-600" : "text-emerald-700"}>{erros} com erro</span>. A importação <b>substitui a lista inteira</b> dos perfis que estão no arquivo; os demais ficam como estão.</p>
        <div className="max-h-[45vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Linha</th><th className="p-2">Perfil</th><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2 text-right">Quantidade</th><th className="p-2">Unid.</th><th className="p-2">Validação</th></tr></thead>
          <tbody>{previa.linhas.map((l) => <tr key={l.linha} className={`border-t ${l.erros.length ? "bg-red-50" : ""}`}>
            <td className="p-2 text-xs text-muted-foreground">{l.linha}</td><td className="p-2 font-bold">{l.perfil || "—"}</td><td className="p-2 font-mono text-xs">{l.sku}</td><td className="p-2">{l.descricao}</td>
            <td className="p-2 text-right tabular-nums">{un(l.quantidade)}</td><td className="p-2 text-xs">{l.unidade ?? ""}</td>
            <td className="p-2 text-xs">{l.erros.length ? <span className="text-red-700">{l.erros.join("; ")}</span> : l.aviso ? <span className="text-amber-700">{l.aviso}</span> : <span className="text-emerald-700">ok</span>}</td></tr>)}</tbody></table></div>
        <div className="mt-3 flex items-center gap-2">
          <Button disabled={salvando || !!erros || !previa.linhas.length} onClick={async () => { if (await enviar(previa.arquivo, previa.linhas.map((l) => ({ perfil: l.perfil, id_produto: l.sku, descricao: l.descricao, unidade: l.unidade, quantidade: l.quantidade })))) setPrevia(null); }}>
            {salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Confirmar importação</Button>
          {!!erros && <span className="text-xs text-red-600">Corrija as linhas com erro na planilha e importe de novo.</span>}
        </div>
      </Secao>}

      <Secao letra={previa ? "B" : "A"} titulo="Catálogo aprovado · quantidade por perfil">
        <div className="mb-3 grid grid-cols-3 gap-2">{PERFIS.map((p) => <div key={p} className="rounded-lg border bg-card p-3">
          <div className="flex items-baseline justify-between"><span className="text-2xl font-bold">{p}</span><span className="text-xs text-muted-foreground">{totais[p].itens} de {linhas.length} item(ns)</span></div>
          <div className="text-xs text-muted-foreground">{ROT_PERFIL[p].split("· ")[1]} · {un(totais[p].un)} un no total</div></div>)}</div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1"><Search className="absolute left-2 top-2 size-4 text-muted-foreground" /><Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar SKU ou produto" className="h-8 pl-8" /></div>
          {([["todos", "Todos"], ["sem", "Falta quantidade"], ["com", "Com quantidade"]] as const).map(([f, t]) => <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>{t}</Button>)}
        </div>
        {gestor && <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2">
          <Input value={novoSku} onChange={(e) => setNovoSku(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void incluir(); }} placeholder="SKU fora do portfólio" className="h-8 w-44 font-mono" list="ativ-cat-perfil" />
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{novoSku.trim() ? prodNovo?.descricao ?? "SKU fora do estoque do sistema" : "Inclua um produto na lista dos três perfis; a quantidade é digitada na tabela."}</span>
          <Button size="sm" variant="outline" onClick={() => void incluir()}><Plus className="size-4" />Incluir item</Button>
          <datalist id="ativ-cat-perfil">{novoSku.trim().length >= 2 && [...(catQ.data?.values() ?? [])].filter((p) => `${p.sku} ${p.descricao}`.toLowerCase().includes(novoSku.trim().toLowerCase())).slice(0, 30).map((p) => <option key={p.sku} value={p.sku}>{p.descricao}</option>)}</datalist>
        </div>}
        {q.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando o catálogo…</div> : <>
          <div className="max-h-[65vh] overflow-auto rounded-lg border"><table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted"><tr className="text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2">Unid.</th>{PERFIS.map((p) => <th key={p} className="w-28 p-2 text-right">Qtd {p}</th>)}{gestor && <th className="w-10 p-2" />}</tr></thead>
            <tbody>{visiveis.map((l) => <tr key={l.sku} className="border-t">
              <td className="p-2 font-mono text-xs">{l.sku}</td>
              <td className="p-2"><div className="leading-tight">{l.descricao || <span className="italic text-muted-foreground">Sem descrição</span>}</div>
                <span className={`mt-0.5 inline-block rounded px-1.5 text-[10px] font-semibold ${l.origem === "PORTFOLIO" ? "bg-slate-100 text-slate-700" : "bg-violet-100 text-violet-800"}`}>{l.origem === "PORTFOLIO" ? `Portfólio${l.classe ? ` · ${CLASSE[l.classe] ?? l.classe}` : ""}` : l.origem === "INCLUIDO" ? "Incluído" : "Fora do portfólio"}</span></td>
              <td className="p-2 text-xs">{l.unidade ?? ""}</td>
              {PERFIS.map((p) => <td key={p} className="p-1.5">{gestor ? <CelulaQtd valor={l.qtd[p]} rotulo={`Quantidade ${p} ${l.sku}`} onSalvar={(v) => salvarQtd(l, p, v)} /> : <div className="text-right tabular-nums">{un(l.qtd[p])}</div>}</td>)}
              {gestor && <td className="p-1.5">{remover === l.sku
                ? <div className="flex gap-1"><button type="button" title="Confirmar remoção" onClick={async () => { if (await ajustar(l.sku, "REMOVIDO", l.descricao, l.unidade)) toast.success(`${l.descricao || l.sku} removido dos perfis.`); setRemover(null); }} className="rounded bg-red-600 p-1 text-white"><Check className="size-4" /></button><button type="button" title="Cancelar" onClick={() => setRemover(null)} className="rounded p-1 text-muted-foreground hover:bg-muted"><X className="size-4" /></button></div>
                : <button type="button" title="Remover da lista dos perfis" onClick={() => setRemover(l.sku)} className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>}</td>}
            </tr>)}
            {!visiveis.length && <tr><td colSpan={gestor ? 7 : 6} className="p-6 text-center text-xs text-muted-foreground">{linhas.length ? "Nenhum item neste filtro." : "Nenhum item no portfólio vigente. Cadastre o portfólio no Abastecimento ou inclua itens."}</td></tr>}</tbody></table></div>
          <p className="mt-2 text-xs text-muted-foreground">{gestor ? "Digite a quantidade de cada perfil: grava sozinho ao parar de digitar ou sair do campo. Vazio ou 0 deixa o item fora daquele perfil." : "Somente gestores alteram as quantidades."}</p>
        </>}
      </Secao>

      {!!cat?.removidos.length && <Secao letra={previa ? "C" : "B"} titulo={`Removidos da lista (${cat.removidos.length})`} acao={<button type="button" onClick={() => setVerRem((v) => !v)} className="text-xs font-semibold text-primary underline">{verRem ? "Ocultar" : "Mostrar"}</button>}>
        {verRem ? <table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2">Removido por</th><th className="p-2" /></tr></thead>
          <tbody>{cat.removidos.map((a) => <tr key={a.chave} className="border-b"><td className="p-2 font-mono text-xs">{a.id_produto}</td><td className="p-2">{a.descricao ?? catQ.data?.get(chaveSku(a.id_produto))?.descricao ?? ""}</td>
            <td className="p-2 text-xs">{a.por_nome ?? "—"} · {new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
            <td className="p-2 text-right">{gestor && <Button size="sm" variant="outline" onClick={async () => { if (await ajustar(a.id_produto, "INCLUIDO", a.descricao, a.unidade)) toast.success("Item de volta à lista; digite as quantidades."); }}><RotateCcw className="size-3.5" />Restaurar</Button>}</td></tr>)}</tbody></table>
          : <p className="text-xs text-muted-foreground">Itens tirados da lista dos três perfis (também do portfólio). Restaure quando precisar de novo.</p>}
      </Secao>}

      <Secao letra={previa ? "D" : "C"} titulo="Histórico de importações" acao={<button type="button" onClick={() => setVerHist((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline"><History className="size-3.5" />{verHist ? "Ocultar" : "Mostrar"}</button>}>
        {verHist ? <table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Quando</th><th className="p-2">Arquivo</th><th className="p-2">Perfis</th><th className="p-2 text-right">Linhas</th><th className="p-2">Por</th></tr></thead>
          <tbody>{(q.data?.historico ?? []).map((h: any) => <tr key={h.id} className="border-b"><td className="p-2 text-xs">{new Date(h.importado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td className="p-2">{h.arquivo}</td><td className="p-2 font-bold">{(h.perfis ?? []).join(", ")}</td><td className="p-2 text-right">{h.linhas}</td><td className="p-2 text-xs">{h.importado_por_nome}</td></tr>)}
            {!(q.data?.historico ?? []).length && <tr><td colSpan={5} className="p-4 text-center text-xs text-muted-foreground">Nenhuma importação ainda.</td></tr>}</tbody></table>
          : <p className="text-xs text-muted-foreground">{(q.data?.historico ?? []).length} importação(ões) registrada(s). Cada importação de planilha guarda quem, quando e quais perfis mudaram; a digitação na tabela grava quem alterou cada item.</p>}
      </Secao>
    </div>
  );
}

/** Célula de quantidade com salvamento automático (1 s depois de parar de digitar, ou ao sair do campo). */
function CelulaQtd({ valor, rotulo, onSalvar }: { valor: number | null; rotulo: string; onSalvar: (v: number | null) => Promise<void> }) {
  const fmt = (v: number | null) => (v == null || v === 0 ? "" : String(v).replace(".", ","));
  const [txt, setTxt] = useState(fmt(valor));
  const [estado, setEstado] = useState<"ok" | "pendente" | "salvando" | "salvo" | "erro">("ok");
  const [erro, setErro] = useState("");
  const gravado = useRef(valor ?? null); const timer = useRef<ReturnType<typeof setTimeout> | null>(null); const focado = useRef(false);
  useEffect(() => { if (!focado.current && estado !== "pendente" && estado !== "salvando") { setTxt(fmt(valor)); gravado.current = valor ?? null; } }, [valor]); // eslint-disable-line react-hooks/exhaustive-deps
  async function salvar(t: string) {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const v = lerQuantidade(t);
    if (Number.isNaN(v)) { setEstado("erro"); setErro("Quantidade inválida"); return; }
    const alvo = v === 0 ? null : v;
    if (alvo === (gravado.current || null)) { setEstado((e) => (e === "pendente" ? "ok" : e)); return; }
    setEstado("salvando");
    try { await onSalvar(alvo); gravado.current = alvo; setEstado("salvo"); setTimeout(() => setEstado((e) => (e === "salvo" ? "ok" : e)), 1500); }
    catch (e: any) { setEstado("erro"); setErro(e?.message ?? "Não salvou"); toast.error(`${rotulo}: ${e?.message ?? "não salvou"}`); }
  }
  return (
    <div className="relative">
      <Input value={txt} inputMode="decimal" aria-label={rotulo} placeholder="—" title={estado === "erro" ? erro : undefined}
        className={`h-8 pr-6 text-right tabular-nums ${estado === "erro" ? "border-red-500" : ""}`}
        onFocus={() => { focado.current = true; }}
        onBlur={() => { focado.current = false; void salvar(txt); }}
        onChange={(e) => { const t = e.target.value; setTxt(t); setEstado("pendente"); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void salvar(t), 1000); }} />
      <span className="pointer-events-none absolute right-1.5 top-2">{estado === "salvando" || estado === "pendente" ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : estado === "salvo" ? <Check className="size-3.5 text-emerald-600" /> : estado === "erro" ? <AlertTriangle className="size-3.5 text-red-600" /> : null}</span>
    </div>
  );
}
