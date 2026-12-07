// Dashboard Suprimentos — padrão dos painéis (cabeçalho escuro, blocos A, B, C…), consolidando os módulos do pilar.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft, Boxes, ClipboardList, LayoutDashboard, Loader2, MapPin, PackageCheck, Truck } from "lucide-react";
import { ExportarHtmlButton } from "@/components/app/ExportarHtmlButton";
import { AtlasGrafico, atlasCores } from "@/components/atlas/AtlasGrafico";
import { Secao, TabelaRolavel, Th } from "@/components/abast-dash/comum";
import { PERIODOS, ROT_STATUS, carregarSuprimentos, montarSuprimentos, type Periodo } from "@/lib/suprimentos-dash";

export const Route = createFileRoute("/_authenticated/suprimentos/dashboard")({
  component: SuprimentosDashboard,
  head: () => ({ meta: [{ title: "Dashboard Suprimentos" }, { name: "description", content: "Estoque, validade, requisições, FEFO, recebimentos e endereçamento WMS numa visão consolidada de Suprimentos." }] }),
});

const brl = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }));
const un = (v: number | null | undefined, d = 0) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: d }));
const dmy = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
const hojeBrt = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const COR_FAIXA: Record<string, string> = { "Vencido": "#991b1b", "Até 30 dias": "#dc2626", "31 a 60 dias": "#f97316", "61 a 90 dias": "#eab308", "91 a 180 dias": "#16a34a", "Acima de 180 dias": "#2E7D6B", "Sem validade": "#94a3b8" };

function SuprimentosDashboard() {
  const [periodo, setPeriodo] = useState<Periodo>("mes_atual");
  const q = useQuery({ queryKey: ["dash-suprimentos"], queryFn: carregarSuprimentos, staleTime: 120000 });
  const hoje = hojeBrt();
  const r = useMemo(() => (q.data ? montarSuprimentos(q.data, periodo, hoje) : null), [q.data, periodo, hoje]);
  const atualizado = q.dataUpdatedAt ? new Date(q.dataUpdatedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
  const rotPeriodo = PERIODOS.find((p) => p[0] === periodo)?.[1] ?? "";

  return (
    <div className="w-full space-y-4" id="dash-suprimentos">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-slate-900 px-5 py-4 text-white">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-bold"><LayoutDashboard className="size-5" /> Dashboard Suprimentos <span className="ml-2 text-sm font-normal text-slate-300">Estoque · FEFO · Requisições · Recebimentos · WMS</span></h1>
          <p className="mt-1 text-xs text-slate-300">Os números seguem as mesmas regras de cada módulo do pilar Suprimentos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExportarHtmlButton targetId="dash-suprimentos" titulo="Dashboard Suprimentos" filtros={[{ label: "Período", valor: rotPeriodo }]} className="border-slate-600 bg-transparent text-white hover:bg-slate-800 hover:text-white" />
          <div className="text-xs text-slate-300">Leitura: {atualizado}</div>
        </div>
      </div>

      {q.isError ? <div className="rounded-xl border bg-card p-6 text-sm text-destructive">Não foi possível carregar os dados: {String((q.error as Error)?.message ?? q.error)}</div>
        : q.isLoading || !r ? <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando os módulos de Suprimentos…</div> : (
        <>
          <Secao letra="A" titulo="Filtros">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-wrap gap-1">
                {PERIODOS.map(([v, rot]) => <button key={v} type="button" onClick={() => setPeriodo(v)} className={`h-9 rounded-md border px-3 text-xs font-semibold ${periodo === v ? "bg-slate-900 text-white" : "bg-background hover:bg-muted"}`}>{rot}</button>)}
              </div>
              <p className="text-[11px] text-muted-foreground">O período vale para requisições, FEFO e confirmações. Estoque, validade, notas pendentes e WMS mostram a posição atual.</p>
              <button type="button" onClick={() => setPeriodo("mes_atual")} className="ml-auto h-9 rounded-md border bg-muted px-4 text-xs font-semibold hover:bg-muted/70">Limpar filtros</button>
            </div>
          </Secao>

          <Secao letra="B" titulo="Indicadores">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-muted-foreground">Posição atual e indicadores do período ({rotPeriodo})</div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi t="Valor em estoque" v={brl(r.kpi.valorEstoque)} s={`${un(r.kpi.skusEstoque)} SKUs em ${un(r.kpi.almoxEstoque)} almoxarifados`} cor="border-l-slate-700" />
                <Kpi t="A vencer em 30 dias" v={brl(r.kpi.vencer30)} s={`${un(r.kpi.lotesVencer30)} lote(s)${r.kpi.lotesVencidos ? ` · vencido: ${brl(r.kpi.vencido)}` : " · nenhum lote vencido"}`} cor={r.kpi.vencer30 || r.kpi.vencido ? "border-l-red-500" : "border-l-emerald-500"} vc={r.kpi.vencer30 || r.kpi.vencido ? "text-red-600" : ""} />
                <Kpi t="Requisições em aberto" v={un(r.kpi.reqAbertas)} s={`${brl(r.kpi.valorAbertas)}${r.kpi.maisAntiga != null ? ` · mais antiga há ${r.kpi.maisAntiga} dia(s)` : ""}`} cor="border-l-amber-500" vc={r.kpi.reqAbertas ? "text-amber-600" : ""} />
                <Kpi t="Atendimento de requisições" v={r.kpi.atendimento == null ? "—" : `${un(r.kpi.atendimento, 1)}%`} s={`${un(r.kpi.atendidas)} atendidas de ${un(r.kpi.validas)} (sem canceladas)`} cor={farolBorda(r.kpi.atendimento, 90, 70)} vc={farolTexto(r.kpi.atendimento, 90, 70)} />
                <Kpi t="Quebra de FEFO" v={r.kpi.fefoTaxa == null ? "—" : `${un(r.kpi.fefoTaxa, 1)}%`} s={`${un(r.kpi.fefoQuebras)} quebra(s) em ${un(r.kpi.fefoAuditadas)} transferências auditadas`} cor={farolBorda(r.kpi.fefoTaxa == null ? null : 100 - r.kpi.fefoTaxa, 95, 90)} vc={farolTexto(r.kpi.fefoTaxa == null ? null : 100 - r.kpi.fefoTaxa, 95, 90)} />
                <Kpi t="NFs pendentes de recebimento" v={un(r.kpi.nfsPendentes)} s={`${brl(r.kpi.valorNfs)} · maior atraso ${un(r.kpi.maiorAtraso)} dia(s) úteis`} cor={r.kpi.maiorAtraso > 5 ? "border-l-red-500" : r.kpi.nfsPendentes ? "border-l-amber-500" : "border-l-emerald-500"} vc={r.kpi.maiorAtraso > 5 ? "text-red-600" : ""} />
                <Kpi t="Transferências sem confirmação" v={un(r.kpi.semConfirmacao)} s={`no período: ${un(r.kpi.transfPeriodo)} transferida(s), ${un(r.kpi.confPeriodo)} confirmada(s), ${un(r.kpi.inconformes)} com inconformidade`} cor={r.kpi.semConfirmacao ? "border-l-amber-500" : "border-l-emerald-500"} vc={r.kpi.semConfirmacao ? "text-amber-600" : ""} />
                <Kpi t="Ocupação WMS" v={r.kpi.wmsPct == null ? "—" : `${un(r.kpi.wmsPct, 1)}%`} s={`${un(r.kpi.wmsOcup)} de ${un(r.kpi.wmsAtivos)} endereços · ${un(r.kpi.wmsSkus)} SKUs endereçados`} cor="border-l-sky-500" vc="text-sky-700" />
              </div>
              <p className="text-right text-[10px] italic text-muted-foreground">Atendimento: verde a partir de 90%, amarelo de 70% a 90%. Quebra de FEFO: verde até 5%, amarelo até 10% (sem embalagens e sem quebras justificadas, como no Controle FEFO). Atraso de NF em dias úteis desde a emissão.</p>
            </div>
          </Secao>

          <div className="grid gap-4 lg:grid-cols-2">
            <Secao letra="C" titulo="Estoque por almoxarifado (R$)">
              <AtlasGrafico data={r.estoqueAlmox} category="almox" horizontal money legend={false} height={Math.max(240, r.estoqueAlmox.length * 28)} series={[{ key: "valor", name: "Valor em estoque", color: atlasCores.accent, money: true }]} />
            </Secao>
            <Secao letra="D" titulo="Validade do estoque (R$ por faixa)">
              <AtlasGrafico data={r.validade} category="faixa" money legend={false} height={280} series={[{ key: "valor", name: "Valor", color: atlasCores.warning, money: true, cores: (l) => COR_FAIXA[String(l.faixa)] ?? atlasCores.muted }]} />
              <p className="mt-1 text-[11px] text-muted-foreground">Lotes por faixa: {r.validade.map((v) => `${v.faixa} ${un(v.lotes)}`).join(" · ")}.</p>
            </Secao>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Secao letra="E" titulo={`Requisições por ${periodo === "tudo" ? "mês" : "semana"}`}>
              {r.reqSerie.length ? <AtlasGrafico data={r.reqSerie} category="rotulo" height={280} series={[{ key: "atendidas", name: "Atendidas", color: atlasCores.success, stack: "s", labels: false }, { key: "abertas", name: "Em andamento", color: atlasCores.warning, stack: "s", labels: false }, { key: "canceladas", name: "Canceladas / não atendidas", color: atlasCores.danger, stack: "s", labels: false }]} /> : <Vazio t="Nenhuma requisição no período." />}
            </Secao>
            <Secao letra="F" titulo="Requisições em aberto" acao={<Link to="/suprimentos/requisicoes" className="text-xs font-semibold text-primary underline">Abrir Requisições</Link>}>
              {r.abertas.length ? <TabelaRolavel titulo="Requisições em aberto" altura="max-h-[280px]">
                <table className="w-full text-xs"><thead className="sticky top-0"><tr><Th c="Nº" /><Th c="Aberta em" /><Th c="De → Para" /><Th c="Status" /><Th c="Valor" d /><Th c="Dias" d /></tr></thead>
                  <tbody>{r.abertas.map((x) => <tr key={x.numero} className="border-t"><td className="p-1.5 font-mono">{x.numero}</td><td className="p-1.5">{dmy(x.created_at)}</td><td className="max-w-[220px] truncate p-1.5" title={`${x.de} → ${x.para}`}>{x.de} → {x.para}</td><td className="p-1.5">{ROT_STATUS[x.status] ?? x.status}</td><td className="p-1.5 text-right tabular-nums">{brl(x.valor_total)}</td><td className={`p-1.5 text-right font-semibold ${x.dias > 7 ? "text-red-600" : x.dias > 2 ? "text-amber-600" : ""}`}>{x.dias}</td></tr>)}</tbody></table>
              </TabelaRolavel> : <Vazio t="Nenhuma requisição em aberto." />}
            </Secao>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Secao letra="G" titulo={`Quebra de FEFO por ${periodo === "tudo" ? "mês" : "semana"}`}>
              {r.fefoSerie.length ? <AtlasGrafico data={r.fefoSerie} category="rotulo" height={280} series={[{ key: "auditadas", name: "Transferências auditadas", color: atlasCores.accent, opacity: 0.55, labels: false }, { key: "quebras", name: "Quebras", color: atlasCores.danger }, { key: "taxa", name: "Taxa de quebra %", color: atlasCores.warning, line: true, right: true, percent: true }]} /> : <Vazio t="Nenhuma checagem de FEFO no período." />}
            </Secao>
            <Secao letra="H" titulo="Quebras de FEFO por destino" acao={<Link to="/suprimentos/fefo" className="text-xs font-semibold text-primary underline">Abrir Controle FEFO</Link>}>
              {r.fefoDestino.length ? <TabelaRolavel titulo="Quebras de FEFO por destino" altura="max-h-[280px]">
                <table className="w-full text-xs"><thead className="sticky top-0"><tr><Th c="Destino" /><Th c="Auditadas" d /><Th c="Quebras" d /><Th c="Taxa" d /></tr></thead>
                  <tbody>{r.fefoDestino.map((d) => <tr key={d.destino} className="border-t"><td className="p-1.5">{d.destino}</td><td className="p-1.5 text-right">{un(d.auditadas)}</td><td className="p-1.5 text-right font-semibold">{un(d.quebras)}</td><td className={`p-1.5 text-right ${d.taxa > 10 ? "text-red-600" : d.taxa > 5 ? "text-amber-600" : "text-emerald-700"}`}>{un(d.taxa, 1)}%</td></tr>)}</tbody></table>
              </TabelaRolavel> : <Vazio t="Sem transferências auditadas no período." />}
            </Secao>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Secao letra="I" titulo="NFs de transferência pendentes de recebimento" acao={<Link to="/suprimentos/farol-recebimento" className="text-xs font-semibold text-primary underline">Abrir Farol de Recebimento</Link>}>
              {r.nfs.length ? <TabelaRolavel titulo="NFs pendentes de recebimento" altura="max-h-[280px]">
                <table className="w-full text-xs"><thead className="sticky top-0"><tr><Th c="NF" /><Th c="Emissão" /><Th c="De → Para" /><Th c="Itens" d /><Th c="Valor" d /><Th c="Dias úteis" d /></tr></thead>
                  <tbody>{r.nfs.map((n) => <tr key={n.nr_nf} className="border-t"><td className="p-1.5 font-mono">{n.nr_nf}</td><td className="p-1.5">{dmy(n.dt_emissao)}</td><td className="max-w-[200px] truncate p-1.5">{n.empresa} → {n.almox}</td><td className="p-1.5 text-right">{un(n.itens)}</td><td className="p-1.5 text-right tabular-nums">{brl(n.valor)}</td><td className={`p-1.5 text-right font-semibold ${n.diasUteis > 5 ? "text-red-600" : n.diasUteis > 2 ? "text-amber-600" : ""}`}>{n.diasUteis}</td></tr>)}</tbody></table>
              </TabelaRolavel> : <Vazio t="Nenhuma nota pendente de recebimento." />}
            </Secao>
            <Secao letra="J" titulo="Transferências fábrica → loja sem confirmação" acao={<Link to="/producao/confirmacao-recebimento" className="text-xs font-semibold text-primary underline">Abrir Confirmação de Recebimento</Link>}>
              {r.semConfirmacao.length ? <TabelaRolavel titulo="Transferências sem confirmação de recebimento" altura="max-h-[280px]">
                <table className="w-full text-xs"><thead className="sticky top-0"><tr><Th c="Requisição" /><Th c="Transferida em" /><Th c="Dias sem confirmação" d /></tr></thead>
                  <tbody>{r.semConfirmacao.map((t) => <tr key={t.numero} className="border-t"><td className="p-1.5 font-mono">{t.numero}</td><td className="p-1.5">{dmy(t.data)}</td><td className={`p-1.5 text-right font-semibold ${t.dias > 3 ? "text-red-600" : t.dias > 1 ? "text-amber-600" : ""}`}>{t.dias}</td></tr>)}</tbody></table>
              </TabelaRolavel> : <Vazio t="Todas as transferências têm recebimento confirmado." />}
              <p className="mt-2 text-[11px] text-muted-foreground">No período: {un(r.kpi.transfPeriodo)} transferência(s), {un(r.kpi.confPeriodo)} confirmada(s), {un(r.kpi.inconformes)} com inconformidade.</p>
            </Secao>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Secao letra="K" titulo="Endereçamento WMS por almoxarifado" acao={<Link to="/wms" className="text-xs font-semibold text-primary underline">Abrir Endereçamento WMS</Link>}>
              {r.wmsAlmox.length ? <table className="w-full text-xs"><thead><tr><Th c="Almoxarifado" /><Th c="Endereços" d /><Th c="Ocupados" d /><Th c="Ocupação" d /><Th c="SKUs" d /></tr></thead>
                <tbody>{r.wmsAlmox.map((w) => <tr key={w.almox} className="border-t"><td className="p-1.5">{w.almox}</td><td className="p-1.5 text-right">{un(w.ativos)}</td><td className="p-1.5 text-right">{un(w.ocupados)}</td><td className="p-1.5 text-right font-semibold">{un(w.pct, 1)}%</td><td className="p-1.5 text-right">{un(w.skus)}</td></tr>)}</tbody></table>
                : <Vazio t="Nenhum endereço WMS cadastrado." />}
            </Secao>
            <Secao letra="L" titulo="Módulos de Suprimentos">
              <div className="grid gap-2 sm:grid-cols-2">
                <Modulo to="/suprimentos/estoque" icon={Boxes} t="Posição de Estoque" s={`${brl(r.kpi.valorEstoque)} · ${un(r.kpi.skusEstoque)} SKUs`} />
                <Modulo to="/suprimentos/fefo" icon={ArrowRightLeft} t="Controle FEFO" s={`${un(r.kpi.fefoQuebras)} quebra(s) no período`} />
                <Modulo to="/suprimentos/requisicoes" icon={ClipboardList} t="Requisições" s={`${un(r.kpi.reqAbertas)} em aberto`} />
                <Modulo to="/producao/confirmacao-recebimento" icon={PackageCheck} t="Confirmação de Recebimento" s={`${un(r.kpi.semConfirmacao)} sem confirmação`} />
                <Modulo to="/suprimentos/farol-recebimento" icon={Truck} t="Farol de Recebimento Pendente" s={`${un(r.kpi.nfsPendentes)} NF(s) pendente(s)`} />
                <Modulo to="/wms" icon={MapPin} t="Endereçamento WMS" s={`${un(r.kpi.wmsOcup)} endereço(s) ocupado(s)`} />
              </div>
            </Secao>
          </div>
        </>
      )}
    </div>
  );
}

function farolBorda(v: number | null, verde: number, amarelo: number) { return v == null ? "border-l-slate-300" : v >= verde ? "border-l-emerald-500" : v >= amarelo ? "border-l-yellow-500" : "border-l-red-500"; }
function farolTexto(v: number | null, verde: number, amarelo: number) { return v == null ? "" : v >= verde ? "text-emerald-600" : v >= amarelo ? "text-yellow-600" : "text-red-600"; }
function Kpi({ t, v, s, cor, vc = "" }: { t: string; v: string; s: string; cor: string; vc?: string }) {
  return <div className={`rounded-xl border border-l-4 bg-card p-3 shadow-sm ${cor}`}><div className="text-[11px] font-semibold uppercase text-muted-foreground">{t}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${vc}`}>{v}</div><div className="mt-1 text-[11px] text-muted-foreground">{s}</div></div>;
}
function Vazio({ t }: { t: string }) { return <div className="rounded-md border border-dashed p-6 text-center text-xs text-muted-foreground">{t}</div>; }
function Modulo({ to, icon: Icon, t, s }: { to: string; icon: React.ComponentType<{ className?: string }>; t: string; s: string }) {
  return <Link to={to} className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted"><Icon className="size-4 shrink-0 text-primary" /><div className="min-w-0"><div className="text-sm font-semibold">{t}</div><div className="truncate text-[11px] text-muted-foreground">{s}</div></div></Link>;
}
