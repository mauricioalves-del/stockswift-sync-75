// Perfis de abastecimento dos eventos de ativação (P, M, G): lista padrão por perfil, importada por planilha
// (com prévia e validação, como a validação de portfólio) e editável à mão; a importação substitui os perfis do arquivo.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { ArrowLeft, Download, History, Loader2, Plus, Save, Tags, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Secao } from "@/components/abast-dash/comum";
import { useAtivPapeis } from "@/components/ativacao/papeis";
import { PERFIS, ROT_PERFIL, carregarCatalogo, chaveSku, prepararPerfis, r3, type LinhaPerfil, type Perfil } from "@/lib/ativacao";

const sb = supabase as any;
export const Route = createFileRoute("/_authenticated/ativacao/perfis")({
  component: PerfisAtivacao,
  head: () => ({ meta: [{ title: "Perfis de Abastecimento · Ativação" }, { name: "description", content: "Lista padrão de produtos por perfil de evento de ativação (P, M, G), com importação por planilha." }] }),
});
const un = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
type Item = { id_produto: string; descricao: string | null; unidade: string | null; quantidade: number };

function PerfisAtivacao() {
  const qc = useQueryClient(); const gestor = !!useAtivPapeis().data?.gestor;
  const [perfil, setPerfil] = useState<Perfil>("M");
  const [previa, setPrevia] = useState<{ arquivo: string; linhas: LinhaPerfil[] } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [edicao, setEdicao] = useState<Item[] | null>(null);
  const [novoSku, setNovoSku] = useState(""); const [novaQtd, setNovaQtd] = useState("");
  const [verHist, setVerHist] = useState(false);
  const arq = useRef<HTMLInputElement>(null);
  const q = useQuery({
    queryKey: ["ativ-perfis"],
    queryFn: async () => {
      const [it, imp] = await Promise.all([
        sb.from("ativ_perfis_itens").select("perfil, id_produto, descricao, unidade, quantidade").eq("ativo", true).order("descricao").limit(5000),
        sb.from("ativ_perfis_importacoes").select("*").order("importado_em", { ascending: false }).limit(50),
      ]);
      if (it.error) throw it.error;
      return { itens: (it.data ?? []) as (Item & { perfil: Perfil })[], historico: imp.data ?? [] };
    },
  });
  const catQ = useQuery({ queryKey: ["ativ-catalogo"], queryFn: carregarCatalogo, staleTime: 600000 });
  const porPerfil = useMemo(() => { const m: Record<string, Item[]> = { P: [], M: [], G: [] }; for (const i of q.data?.itens ?? []) m[i.perfil]?.push(i); return m; }, [q.data]);
  const lista = edicao ?? porPerfil[perfil] ?? [];

  async function ler(f: File) {
    try {
      const w = XLSX.read(await f.arrayBuffer(), { type: "array" }); const aba = w.Sheets[w.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(aba, { defval: "", raw: false });
      if (!rows.length || rows.length > 5000) throw new Error("A planilha deve ter entre 1 e 5000 linhas.");
      const cat = catQ.data ?? await carregarCatalogo();
      setPrevia({ arquivo: f.name, linhas: prepararPerfis(rows, cat) });
    } catch (e: any) { toast.error(e?.message ?? "Não consegui ler a planilha"); }
  }
  async function enviar(arquivo: string, itens: { perfil: string; id_produto: string; descricao: string; unidade: string | null; quantidade: number }[]) {
    setSalvando(true);
    try {
      const { data, error } = await sb.rpc("ativ_importar_perfis", { p_arquivo: arquivo, p_itens: itens }); if (error) throw error;
      toast.success(`Perfil(is) ${(data?.perfis ?? []).join(", ")} atualizado(s): ${data?.linhas ?? itens.length} item(ns).`);
      await qc.invalidateQueries({ queryKey: ["ativ-perfis"] }); return true;
    } catch (e: any) { toast.error(e?.message ?? "Importação não aplicada"); return false; } finally { setSalvando(false); }
  }
  function modelo() {
    const linhas = PERFIS.flatMap((p) => (porPerfil[p] ?? []).map((i) => ({ Perfil: p, SKU: i.id_produto, Produto: i.descricao ?? "", Quantidade: Number(i.quantidade), Unidade: i.unidade ?? "" })));
    const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ Perfil: "P", SKU: "05004058", Produto: "Exemplo — substitua", Quantidade: 10, Unidade: "UN" }], { header: ["Perfil", "SKU", "Produto", "Quantidade", "Unidade"] });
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
          <p className="mt-1 text-xs text-slate-300">Lista padrão de cada perfil de evento. O pedido do evento parte desta lista, desconta o saldo do almox rotativo e aceita itens manuais.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={modelo} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold hover:bg-slate-800"><Download className="size-3.5" />Baixar modelo</button>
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

      <Secao letra={previa ? "B" : "A"} titulo="Listas padrão por perfil" acao={gestor && !edicao ? <Button size="sm" variant="outline" onClick={() => setEdicao([...(porPerfil[perfil] ?? [])])}>Editar perfil {perfil}</Button> : undefined}>
        <div className="mb-3 grid grid-cols-3 gap-2">{PERFIS.map((p) => <button key={p} type="button" disabled={!!edicao} onClick={() => setPerfil(p)} className={`rounded-lg border p-3 text-left disabled:opacity-60 ${perfil === p ? "border-slate-900 bg-slate-900 text-white" : "bg-card hover:bg-muted"}`}>
          <div className="flex items-baseline justify-between"><span className="text-2xl font-bold">{p}</span><span className="text-xs opacity-80">{(porPerfil[p] ?? []).length} item(ns)</span></div>
          <div className="text-xs opacity-80">{ROT_PERFIL[p].split("· ")[1]} · {un(r3((porPerfil[p] ?? []).reduce((s, i) => s + Number(i.quantidade), 0)))} un no total</div></button>)}</div>
        {q.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando…</div> : <>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2 text-right">Quantidade padrão</th><th className="p-2">Unid.</th>{edicao && <th className="p-2" />}</tr></thead>
            <tbody>{lista.map((i, k) => <tr key={i.id_produto} className="border-b">
              <td className="p-2 font-mono text-xs">{i.id_produto}</td><td className="p-2">{i.descricao}</td>
              <td className="p-2 text-right">{edicao ? <Input value={String(i.quantidade)} inputMode="decimal" onChange={(e) => setEdicao((ed) => ed!.map((x, j) => (j === k ? { ...x, quantidade: Number(e.target.value.replace(",", ".")) || 0 } : x)))} className="ml-auto h-8 w-24 text-right" /> : <b className="tabular-nums">{un(Number(i.quantidade))}</b>}</td>
              <td className="p-2 text-xs">{i.unidade ?? ""}</td>
              {edicao && <td className="p-2"><button type="button" onClick={() => setEdicao((ed) => ed!.filter((_, j) => j !== k))} className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>}
            </tr>)}
            {!lista.length && <tr><td colSpan={5} className="p-6 text-center text-xs text-muted-foreground">O perfil {perfil} ainda não tem itens. {gestor ? "Importe a planilha ou edite o perfil." : ""}</td></tr>}</tbody></table></div>
          {edicao && <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-3">
              <Input value={novoSku} onChange={(e) => setNovoSku(e.target.value)} placeholder="SKU" className="h-8 w-40 font-mono" list="ativ-cat-perfil" />
              <Input value={novaQtd} onChange={(e) => setNovaQtd(e.target.value)} placeholder="Qtd" inputMode="decimal" className="h-8 w-24" />
              <span className="min-w-0 flex-1 truncate pb-1.5 text-xs text-muted-foreground">{novoSku.trim() ? prodNovo?.descricao ?? "SKU fora do estoque do sistema" : ""}</span>
              <Button size="sm" variant="outline" onClick={() => {
                const sku = prodNovo?.sku ?? novoSku.trim(); const qtd = Number(novaQtd.replace(",", "."));
                if (!sku || !(qtd > 0)) { toast.error("Informe SKU e quantidade."); return; }
                if (edicao.some((x) => chaveSku(x.id_produto) === chaveSku(sku))) { toast.error("SKU já está no perfil."); return; }
                setEdicao([...edicao, { id_produto: sku, descricao: prodNovo?.descricao ?? "", unidade: prodNovo?.unidade ?? null, quantidade: qtd }]); setNovoSku(""); setNovaQtd("");
              }}><Plus className="size-4" />Adicionar</Button>
              <datalist id="ativ-cat-perfil">{novoSku.trim().length >= 2 && [...(catQ.data?.values() ?? [])].filter((p) => `${p.sku} ${p.descricao}`.toLowerCase().includes(novoSku.trim().toLowerCase())).slice(0, 30).map((p) => <option key={p.sku} value={p.sku}>{p.descricao}</option>)}</datalist>
            </div>
            <div className="flex gap-2">
              <Button disabled={salvando || !edicao.length || edicao.some((x) => !(x.quantidade > 0))} onClick={async () => { if (await enviar(`Edição manual · perfil ${perfil}`, edicao.map((x) => ({ perfil, id_produto: x.id_produto, descricao: x.descricao ?? "", unidade: x.unidade, quantidade: x.quantidade })))) setEdicao(null); }}>{salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar perfil {perfil}</Button>
              <Button variant="ghost" onClick={() => setEdicao(null)}>Cancelar</Button>
            </div>
          </div>}
        </>}
      </Secao>

      <Secao letra={previa ? "C" : "B"} titulo="Histórico de importações" acao={<button type="button" onClick={() => setVerHist((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline"><History className="size-3.5" />{verHist ? "Ocultar" : "Mostrar"}</button>}>
        {verHist ? <table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Quando</th><th className="p-2">Arquivo</th><th className="p-2">Perfis</th><th className="p-2 text-right">Linhas</th><th className="p-2">Por</th></tr></thead>
          <tbody>{(q.data?.historico ?? []).map((h: any) => <tr key={h.id} className="border-b"><td className="p-2 text-xs">{new Date(h.importado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td className="p-2">{h.arquivo}</td><td className="p-2 font-bold">{(h.perfis ?? []).join(", ")}</td><td className="p-2 text-right">{h.linhas}</td><td className="p-2 text-xs">{h.importado_por_nome}</td></tr>)}
            {!(q.data?.historico ?? []).length && <tr><td colSpan={5} className="p-4 text-center text-xs text-muted-foreground">Nenhuma importação ainda.</td></tr>}</tbody></table>
          : <p className="text-xs text-muted-foreground">{(q.data?.historico ?? []).length} importação(ões) registrada(s). Cada importação ou edição guarda quem, quando e quais perfis mudaram.</p>}
      </Secao>
    </div>
  );
}
