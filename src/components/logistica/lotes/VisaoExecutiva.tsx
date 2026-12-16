// Visão executiva do lote: três grupos (fora do estado de SP, interior de SP, Grande SP por rota própria — Nelson ou terceiro) e, em cada um,
// a situação por status — cotação, serviço escolhido e pedido no Melhor Envio — além de frete, prazo e rotas.
import { Car, MapPinned, Truck } from "lucide-react";
import { brl, nf } from "@/components/logistica/ui";
import { ROT_GRUPO, regiaoDasRotas, visaoExecutiva, type GrupoExec, type ResumoGrupo } from "@/lib/cotacao-lote";
import { ROT_STATUS_ME } from "@/lib/pedido-me";
import { custoPorGrupo } from "./useOperador";

const COR: Record<GrupoExec, string> = { FORA_SP: "border-t-violet-500", INTERIOR_SP: "border-t-sky-500", GRANDE_SP: "border-t-emerald-500" };
const ICONE: Record<GrupoExec, any> = { FORA_SP: Truck, INTERIOR_SP: MapPinned, GRANDE_SP: Car };
const ROT_PED: Record<string, string> = { SEM_PEDIDO: "Sem pedido", ...ROT_STATUS_ME };

function Barra({ partes }: { partes: { n: number; cor: string; rot: string }[] }) {
  const tot = partes.reduce((s, p) => s + p.n, 0);
  if (!tot) return null;
  return <div className="mt-1 flex h-2 w-full overflow-hidden rounded bg-muted" role="img" aria-label={partes.map((p) => `${p.rot}: ${p.n}`).join(", ")}>
    {partes.filter((p) => p.n).map((p) => <div key={p.rot} className={p.cor} style={{ width: `${(p.n / tot) * 100}%` }} title={`${p.rot}: ${p.n}`} />)}
  </div>;
}
const Linha = ({ r, v, forte }: { r: string; v: string; forte?: boolean }) => <div className="flex justify-between gap-2 text-xs"><span className="text-muted-foreground">{r}</span><span className={`tabular-nums ${forte ? "font-semibold" : ""}`}>{v}</span></div>;

export type OperadorResumo = { rotulo: string; total: number; tarifaNelson: number; terceiro: boolean; porRota: Record<string, { total: number; pedagio: number }>; pedagioTotal: number; fechado?: number | null; rpa?: boolean };
export function VisaoExecutiva({ itens, cobrar, rotas, operador }: { itens: any[]; cobrar: (i: any) => number | null; rotas: any[]; operador: OperadorResumo }) {
  const v = visaoExecutiva(itens, cobrar, regiaoDasRotas(rotas));
  const km = rotas.reduce((s, r) => s + Number(r.km_total ?? 0), 0);
  const custoNelson = operador.total; const quem = operador.rotulo;
  const porGrupo = custoPorGrupo(rotas, operador.porRota, itens);
  const totalFrete = v.FORA_SP.frete + v.INTERIOR_SP.frete;

  function Card({ x }: { x: ResumoGrupo }) {
    const Ic = ICONE[x.grupo];
    const ufs = Object.entries(x.ufs).sort((a, b) => b[1] - a[1]);
    return <div className={`rounded-xl border border-t-4 ${COR[x.grupo]} bg-card p-3`}>
      <div className="flex items-center gap-2 text-sm font-semibold"><Ic className="size-4" />{ROT_GRUPO[x.grupo]}</div>
      <div className="mt-1 flex items-baseline gap-2"><span className="text-3xl font-bold tabular-nums">{nf(x.entregas)}</span><span className="text-xs text-muted-foreground">entrega(s){itens.length ? ` · ${nf((x.entregas / itens.length) * 100, 0)}% do lote` : ""}</span></div>
      {x.grupo !== "GRANDE_SP" && ufs.length > 0 && <div className="text-[11px] text-muted-foreground">{ufs.slice(0, 8).map(([u, n]) => `${u} ${n}`).join(" · ")}{ufs.length > 8 ? " …" : ""}</div>}

      {x.rotaPropria > 0 && (() => { const cg = porGrupo[x.grupo]; return <div className="mt-2 space-y-1">
        <Linha r={`Rota própria · ${quem}`} v={nf(x.rotaPropria)} forte />
        <Barra partes={[{ n: x.roteirizadas, cor: "bg-emerald-500", rot: "Roteirizadas" }, { n: x.rotaPropria - x.roteirizadas, cor: "bg-amber-400", rot: "Sem rota" }]} />
        <Linha r="Roteirizadas" v={`${nf(x.roteirizadas)} em ${nf(cg.rotas)} rota(s)`} />
        {x.rotaPropria - x.roteirizadas > 0 && <Linha r="Ainda sem rota" v={nf(x.rotaPropria - x.roteirizadas)} />}
        <Linha r="Km previstos (ida e volta)" v={nf(cg.km, 1)} />
        {cg.pedagio > 0 && <Linha r="Pedágios" v={brl(cg.pedagio)} />}
        <Linha r={operador.fechado != null ? `Frete real (${operador.rpa ? "RPA" : "frete fechado"}, rateado pelas rotas)` : operador.terceiro ? "Frete real estimado (combustível, desgaste, motorista e pedágio)" : `Frete real estimado Nelson (${brl(operador.tarifaNelson)}/km + pedágio)`} v={brl(cg.custo)} forte />
        {x.cobrarPropria > 0 && <Linha r="A cobrar dos clientes" v={brl(x.cobrarPropria)} />}
        <Linha r="Frete médio" v={x.roteirizadas ? brl(cg.custo / x.roteirizadas) : "—"} />
        {x.referencia > 0 && <Linha r="Se fosse por Correios (referência)" v={brl(x.referencia)} />}
        {x.referencia > 0 && cg.rotas > 0 && <Linha r={x.referencia >= cg.custo ? "Economia com a rota própria" : "Correios sairia mais barato em"} v={brl(Math.abs(x.referencia - cg.custo))} forte />}
      </div>; })()}
      {(x.transportadora > 0 || x.rotaPropria === 0) && <div className={`mt-2 space-y-1 ${x.rotaPropria > 0 ? "border-t pt-2" : ""}`}>
        {x.rotaPropria > 0 && <div className="text-[11px] font-semibold uppercase text-muted-foreground">Por transportadora</div>}
        <Linha r="Cotação" v={`${nf(x.cotadas)} cotadas${x.pendentes ? ` · ${nf(x.pendentes)} pendentes` : ""}${x.erros ? ` · ${nf(x.erros)} com erro` : ""}`} />
        <Barra partes={[{ n: x.cotadas, cor: "bg-emerald-500", rot: "Cotadas" }, { n: x.pendentes, cor: "bg-amber-400", rot: "Pendentes" }, { n: x.erros, cor: "bg-red-500", rot: "Com erro" }]} />
        <Linha r="Frete real" v={brl(x.frete)} forte />
        <Linha r="A cobrar dos clientes" v={brl(x.cobrar)} />
        <Linha r="Frete médio" v={x.cotadas ? brl(x.frete / x.cotadas) : "—"} />
        <Linha r="Prazo médio (dias úteis)" v={x.prazoMedio != null ? nf(x.prazoMedio, 1) : "—"} />
        <Linha r="Serviço" v={Object.entries(x.servicos).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}`).join(" · ") || "—"} />
      </div>}

      {x.transportadora > 0 && <div className="mt-2 border-t pt-2">
        <div className="text-[11px] font-semibold uppercase text-muted-foreground">Pedido no Melhor Envio</div>
        <Barra partes={[["SEM_PEDIDO", "bg-slate-300"], ["CARRINHO", "bg-sky-400"], ["PAGA", "bg-violet-400"], ["GERADA", "bg-emerald-400"], ["POSTADA", "bg-emerald-600"], ["ENTREGUE", "bg-emerald-800"], ["NAO_ENTREGUE", "bg-red-500"], ["CANCELADA", "bg-slate-500"]].map(([k, c]) => ({ n: x.pedidos[k] ?? 0, cor: c, rot: ROT_PED[k] }))} />
        <div className="mt-1 flex flex-wrap gap-x-2 text-[11px]">{Object.entries(x.pedidos).sort((a, b) => b[1] - a[1]).map(([k, n]) => <span key={k}><span className="text-muted-foreground">{ROT_PED[k] ?? k}</span> <b className="tabular-nums">{n}</b></span>)}</div>
      </div>}
    </div>;
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <div className="text-sm font-semibold">Visão executiva</div>
      <div className="text-xs text-muted-foreground">Transportadoras {brl(totalFrete)} · rota própria ({quem}) {operador.fechado != null ? (operador.rpa ? "RPA" : "frete fechado") : "estimado"} {brl(custoNelson)} · <b className="text-foreground">total logística {brl(totalFrete + custoNelson + v.GRANDE_SP.frete)}</b></div>
    </div>
    <div className="grid gap-3 md:grid-cols-3"><Card x={v.FORA_SP} /><Card x={v.INTERIOR_SP} /><Card x={v.GRANDE_SP} /></div>
  </div>;
}
