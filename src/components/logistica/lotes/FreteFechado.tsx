// Frete fechado da rota própria: valor direto ou calculadora de RPA (o motorista recebe o líquido combinado e a Mágio
// paga o bruto, que vira o frete fechado do lote). Guarda em parametros.rota_fechado (+ parametros.rota_rpa no RPA).
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { brl, sb } from "@/components/logistica/ui";
import { lerRpaLote, paramsDoRpa, rpaDoLiquido, RPA_PADRAO } from "@/lib/rpa";
import { freteFechado } from "./useOperador";

const num = (txt: string) => { const t = txt.trim().replace(/[R$%\s]/g, ""); if (t === "") return null; const v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(v) ? v : NaN; };
const txt = (v: number | null | undefined) => (v == null ? "" : String(v).replace(".", ","));
const cls = "h-7 rounded-md border bg-background px-1 text-xs text-foreground";

export function FreteFechado({ lote, onAtualizar }: { lote: any; onAtualizar: () => Promise<unknown> | void }) {
  const par = lote?.parametros ?? {};
  const fechado = freteFechado(lote);
  const rpaSalvo = lerRpaLote(par);
  const [modo, setModo] = useState<"VALOR" | "RPA">(rpaSalvo ? "RPA" : "VALOR");
  const [f, setF] = useState({ liquido: txt(rpaSalvo?.liquido), iss: txt(rpaSalvo?.iss_pct ?? RPA_PADRAO.issPct), inss: txt(rpaSalvo?.inss_pct ?? RPA_PADRAO.inssPct), irrf: txt(rpaSalvo?.irrf ?? 0) });
  const chave = JSON.stringify([par.rota_fechado ?? null, par.rota_rpa ?? null]);
  useEffect(() => {
    const r = lerRpaLote(lote?.parametros ?? {}); setModo(r ? "RPA" : "VALOR");
    setF({ liquido: txt(r?.liquido), iss: txt(r?.iss_pct ?? RPA_PADRAO.issPct), inss: txt(r?.inss_pct ?? RPA_PADRAO.inssPct), irrf: txt(r?.irrf ?? 0) });
  }, [chave]); // eslint-disable-line react-hooks/exhaustive-deps

  async function gravar(novo: Record<string, any>, msg: string) {
    const r = await sb.from("log_lotes_cotacao").update({ parametros: novo }).eq("id", lote.id);
    if (r.error) { toast.error(r.error.message); return; }
    toast.success(msg); await onAtualizar();
  }
  async function salvarValor(t: string) {
    const v = num(t); if (v != null && !(v > 0)) { toast.error("Informe o frete fechado em reais (ex.: 2500)."); return; }
    if ((v ?? null) === fechado && !par.rota_rpa) return;
    const novo = { ...par }; delete novo.rota_rpa; if (v == null) delete novo.rota_fechado; else novo.rota_fechado = Math.round(v * 100) / 100;
    await gravar(novo, v == null ? "Frete fechado removido: vale o custo calculado." : `Frete fechado em ${brl(v)}: diferença distribuída entre as rotas.`);
  }
  // prévia do RPA com o que está digitado
  const liq = num(f.liquido), iss = num(f.iss), inss = num(f.inss), irrf = num(f.irrf) ?? 0;
  const valido = liq != null && liq > 0 && iss != null && iss >= 0 && iss < 50 && inss != null && inss >= 0 && inss < 50 && Number.isFinite(irrf) && irrf >= 0;
  const calc = valido ? rpaDoLiquido(liq!, { issPct: iss!, inssPct: inss!, irrf }) : null;
  async function salvarRpa() {
    if (!f.liquido.trim()) { if (par.rota_rpa) { const novo = { ...par }; delete novo.rota_rpa; delete novo.rota_fechado; await gravar(novo, "RPA removido: vale o custo calculado."); } return; }
    if (!calc) { toast.error("Confira o líquido e as alíquotas do RPA."); return; }
    const rpa = { liquido: Math.round(liq! * 100) / 100, iss_pct: iss!, inss_pct: inss!, irrf: Math.round(irrf * 100) / 100 };
    if (JSON.stringify(rpa) === JSON.stringify(par.rota_rpa ?? null) && fechado === calc.bruto) return;
    await gravar({ ...par, rota_rpa: rpa, rota_fechado: calc.bruto }, `RPA: motorista recebe ${brl(calc.liquido)} e a Mágio paga ${brl(calc.bruto)} (frete fechado).`);
  }
  const salvo = rpaSalvo ? rpaDoLiquido(rpaSalvo.liquido, paramsDoRpa(rpaSalvo)) : null;
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); };

  return (
    <div className="mt-1 space-y-1 text-[11px] text-muted-foreground">
      <div className="flex flex-wrap items-center gap-1">Frete fechado
        <select className={cls} value={modo} onChange={(e) => setModo(e.target.value as any)} title="Valor fechado direto ou RPA (calcula o bruto a partir do líquido do motorista)">
          <option value="VALOR">valor (R$)</option><option value="RPA">RPA (líquido ao motorista)</option>
        </select>
        {modo === "VALOR" && <input key={chave} className={`${cls} w-24`} inputMode="decimal" placeholder="calculado" defaultValue={txt(fechado)}
          onBlur={(e) => void salvarValor(e.target.value)} onKeyDown={onKey} title="Valor combinado com os motoristas para todas as rotas; a diferença para o calculado é distribuída entre as rotas na proporção do custo de cada uma. Deixe em branco para usar o calculado." />}
      </div>
      {modo === "RPA" && (
        <div className="rounded-md border bg-muted/30 p-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <label className="flex items-center gap-1">Líquido R$<input className={`${cls} w-20`} inputMode="decimal" placeholder="2300" value={f.liquido} onChange={(e) => setF({ ...f, liquido: e.target.value })} onBlur={() => void salvarRpa()} onKeyDown={onKey} /></label>
            <label className="flex items-center gap-1">ISS %<input className={`${cls} w-10`} inputMode="decimal" value={f.iss} onChange={(e) => setF({ ...f, iss: e.target.value })} onBlur={() => void salvarRpa()} onKeyDown={onKey} /></label>
            <label className="flex items-center gap-1">INSS %<input className={`${cls} w-10`} inputMode="decimal" value={f.inss} onChange={(e) => setF({ ...f, inss: e.target.value })} onBlur={() => void salvarRpa()} onKeyDown={onKey} /></label>
            <label className="flex items-center gap-1" title="IRRF retido no RPA (veja na tela do RPA no ERP; com o rendimento até a faixa de isenção é zero)">IRRF R$<input className={`${cls} w-14`} inputMode="decimal" value={f.irrf} onChange={(e) => setF({ ...f, irrf: e.target.value })} onBlur={() => void salvarRpa()} onKeyDown={onKey} /></label>
          </div>
          {calc ? (
            <div className="mt-1 tabular-nums">
              Mágio paga (bruto) <b className="text-foreground">{brl(calc.bruto)}</b> · ISS {brl(calc.iss)} · INSS {brl(calc.inss)}{calc.irrf ? ` · IRRF ${brl(calc.irrf)}` : ""} · motorista recebe <b className="text-foreground">{brl(calc.liquido)}</b>
              {salvo && salvo.bruto === calc.bruto ? <span className="text-emerald-700"> · aplicado como frete fechado</span> : <span className="text-amber-700"> · saia do campo para aplicar</span>}
            </div>
          ) : <div className="mt-1">Informe o líquido combinado com o(s) motorista(s): o bruto do RPA vira o frete fechado. INSS de 11% limitado ao teto, truncado no centavo como no ERP.</div>}
        </div>
      )}
    </div>
  );
}
