// Cadastro de motoristas terceiros (rota própria na Grande SP): motorista, veículo (tipo, motor, combustível, consumo),
// capacidade de carga, remuneração e custo por km; e o preço dos combustíveis usado no cálculo.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Save, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, brl, inputCls, nf, sb } from "@/components/logistica/ui";
import { CAPACIDADE_TIPICA, DESGASTE_TIPICO, MOTORES, ROT_TIPO, consumoSugerido, custoRota, lerMotorista, novoMotorista, type Motorista } from "@/lib/terceiros";
import { useMotoristas, usePrecosCombustivel } from "./useOperador";

type Form = Record<keyof Motorista, any>;
const paraForm = (m: Motorista): Form => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === "number" ? String(v).replace(".", ",") : v ?? ""])) as Form;

export function MotoristasDialog({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const qc = useQueryClient(); const mot = useMotoristas(); const precos = usePrecosCombustivel();
  const [f, setF] = useState<Form | null>(null); const [ocupado, setOcupado] = useState(false);
  const [pc, setPc] = useState<{ gasolina: string; etanol: string; diesel: string } | null>(null);
  useEffect(() => { if (precos.data && !pc) setPc({ gasolina: String(precos.data.gasolina).replace(".", ","), etanol: String(precos.data.etanol).replace(".", ","), diesel: String(precos.data.diesel).replace(".", ",") }); }, [precos.data]);

  const set = (k: keyof Motorista, v: any) => {
    const n: Form = { ...(f as Form), [k]: v };
    // trocou tipo/motor/combustível → sugere consumo, capacidade e desgaste típicos (dá para ajustar)
    if (k === "tipo_veiculo" || k === "motor" || k === "combustivel") {
      n.consumo_km_l = String(consumoSugerido(n.tipo_veiculo, n.motor, n.combustivel)).replace(".", ",");
      if (k === "tipo_veiculo") { n.capacidade_kg = String(CAPACIDADE_TIPICA[n.tipo_veiculo as keyof typeof CAPACIDADE_TIPICA].kg); n.capacidade_litros = String(CAPACIDADE_TIPICA[n.tipo_veiculo as keyof typeof CAPACIDADE_TIPICA].litros); n.custo_km_desgaste = String(DESGASTE_TIPICO[n.tipo_veiculo as keyof typeof DESGASTE_TIPICO]).replace(".", ","); }
    }
    setF(n);
  };
  async function salvar() {
    if (!f) return; const m = lerMotorista(f);
    if (!m.nome) { toast.error("Informe o nome do motorista."); return; }
    setOcupado(true);
    try {
      const { id, ...dados } = m as any;
      const r = id ? await sb.from("log_motoristas").update(dados).eq("id", id) : await sb.from("log_motoristas").insert(dados);
      if (r.error) throw r.error;
      await qc.invalidateQueries({ queryKey: ["log-motoristas"] }); setF(null); toast.success("Motorista salvo.");
    } catch (e: any) { toast.error(e?.message ?? "Não consegui salvar."); } finally { setOcupado(false); }
  }
  async function alternarAtivo(m: Motorista) {
    const r = await sb.from("log_motoristas").update({ ativo: !m.ativo }).eq("id", m.id!);
    if (r.error) toast.error(r.error.message); else await qc.invalidateQueries({ queryKey: ["log-motoristas"] });
  }
  async function salvarPrecos() {
    if (!pc) return;
    const n = (x: string) => Number(x.replace(",", "."));
    const v = { gasolina: n(pc.gasolina), etanol: n(pc.etanol), diesel: n(pc.diesel), fonte: `Informado na tela em ${new Date().toLocaleDateString("pt-BR")}` };
    if (![v.gasolina, v.etanol, v.diesel].every((x) => x > 0)) { toast.error("Preços inválidos."); return; }
    const r = await sb.from("app_config").upsert({ chave: "log_combustivel", valor: v }, { onConflict: "chave" });
    if (r.error) toast.error(`${r.error.message} (só administradores alteram o preço do combustível)`); else { await qc.invalidateQueries({ queryKey: ["log-combustivel"] }); toast.success("Preços dos combustíveis salvos."); }
  }
  // simulação rápida: rota de 80 km e 5 h
  const sim = f ? custoRota({ km: 80, duracao_min: 300 }, lerMotorista(f), precos.data ?? { gasolina: 6.35, etanol: 4.14, diesel: 7.22 }) : null;
  const num = (k: keyof Motorista, l: string, dica?: string) => <Campo l={l}><input className={inputCls} inputMode="decimal" title={dica} value={f?.[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></Campo>;

  return <Dialog open={aberto} onOpenChange={(o) => { if (!o) { setF(null); onClose(); } }}>
    <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
      <DialogHeader><DialogTitle>Motoristas terceiros</DialogTitle></DialogHeader>
      {pc && <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-2 text-sm">
        <b className="mr-1 self-center">Combustível (R$/litro)</b>
        {(["gasolina", "etanol", "diesel"] as const).map((k) => <Campo key={k} l={k[0].toUpperCase() + k.slice(1)}><input className={`${inputCls} w-24`} inputMode="decimal" value={pc[k]} onChange={(e) => setPc({ ...pc, [k]: e.target.value })} /></Campo>)}
        <Button size="sm" variant="outline" onClick={() => void salvarPrecos()}><Save className="size-4" />Salvar preços</Button>
        <span className="text-[11px] text-muted-foreground">{precos.data?.fonte}</span>
      </div>}

      {!f ? <>
        <div className="flex justify-between"><span className="text-xs text-muted-foreground">{(mot.data ?? []).filter((m) => m.ativo).length} ativo(s)</span><Button size="sm" onClick={() => setF(paraForm(novoMotorista()))}><Plus className="size-4" />Novo motorista</Button></div>
        <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm">
          <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Motorista</th><th className="p-2">Veículo</th><th className="p-2 text-right">Consumo</th><th className="p-2 text-right">Carga</th><th className="p-2 text-right">R$/h · mínimo</th><th className="p-2 text-right">Desgaste</th><th className="p-2" /></tr></thead>
          <tbody>{(mot.data ?? []).map((m) => <tr key={m.id} className={`border-t ${m.ativo ? "" : "opacity-50"}`}>
            <td className="p-2"><b>{m.nome}</b><div className="text-xs text-muted-foreground">{[m.telefone, m.pix ? `PIX ${m.pix}` : ""].filter(Boolean).join(" · ")}</div></td>
            <td className="p-2 text-xs">{m.veiculo_modelo ?? ROT_TIPO[m.tipo_veiculo]} {m.motor} · {m.combustivel.toLowerCase()}{m.placa ? ` · ${m.placa}` : ""}</td>
            <td className="p-2 text-right text-xs tabular-nums">{nf(m.consumo_km_l, 1)} km/l</td>
            <td className="p-2 text-right text-xs tabular-nums">{nf(m.capacidade_kg)} kg · {nf(m.capacidade_litros)} L</td>
            <td className="p-2 text-right text-xs tabular-nums">{brl(m.valor_hora)} · {brl(m.diaria_minima)}</td>
            <td className="p-2 text-right text-xs tabular-nums">{brl(m.custo_km_desgaste)}/km</td>
            <td className="p-2 text-right"><Button size="sm" variant="ghost" onClick={() => setF(paraForm(m))}><Pencil className="size-4" /></Button><Button size="sm" variant="ghost" title={m.ativo ? "Desativar" : "Reativar"} onClick={() => void alternarAtivo(m)}><UserX className="size-4" /></Button></td>
          </tr>)}
          {!mot.data?.length && <tr><td colSpan={7} className="p-4 text-center text-xs text-muted-foreground">{mot.isLoading ? "Carregando…" : "Nenhum motorista cadastrado."}</td></tr>}</tbody>
        </table></div>
      </> : <div className="space-y-2">
        <div className="text-xs font-semibold uppercase text-muted-foreground">Motorista</div>
        <div className="grid gap-2 sm:grid-cols-4">
          <Campo l="Nome" className="sm:col-span-2"><input className={inputCls} value={f.nome} onChange={(e) => set("nome", e.target.value)} /></Campo>
          <Campo l="Telefone"><input className={inputCls} value={f.telefone ?? ""} onChange={(e) => set("telefone", e.target.value)} /></Campo>
          <Campo l="CPF/CNPJ (opcional)"><input className={inputCls} value={f.documento ?? ""} onChange={(e) => set("documento", e.target.value)} /></Campo>
          <Campo l="Chave PIX (opcional)" className="sm:col-span-2"><input className={inputCls} value={f.pix ?? ""} onChange={(e) => set("pix", e.target.value)} /></Campo>
        </div>
        <div className="text-xs font-semibold uppercase text-muted-foreground">Veículo</div>
        <div className="grid gap-2 sm:grid-cols-4">
          <Campo l="Tipo"><select className={inputCls} value={f.tipo_veiculo} onChange={(e) => set("tipo_veiculo", e.target.value)}>{Object.entries(ROT_TIPO).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
          <Campo l="Modelo"><input className={inputCls} placeholder="ex.: Fiat Mobi" value={f.veiculo_modelo ?? ""} onChange={(e) => set("veiculo_modelo", e.target.value)} /></Campo>
          <Campo l="Motor"><select className={inputCls} value={f.motor} onChange={(e) => set("motor", e.target.value)}>{MOTORES.map((m) => <option key={m}>{m}</option>)}</select></Campo>
          <Campo l="Combustível"><select className={inputCls} value={f.combustivel} onChange={(e) => set("combustivel", e.target.value)}><option value="GASOLINA">Gasolina</option><option value="ETANOL">Etanol</option><option value="DIESEL">Diesel</option></select></Campo>
          <Campo l="Placa"><input className={inputCls} value={f.placa ?? ""} onChange={(e) => set("placa", e.target.value)} /></Campo>
          {num("consumo_km_l", "Consumo na cidade (km/l)", "Sugerido pelo motor/combustível — ajuste se souber o real")}
          {num("capacidade_kg", "Carga máxima (kg)")}
          {num("capacidade_litros", "Volume de carga (litros)", "Porta-malas + banco rebatido / baú")}
        </div>
        <div className="text-xs font-semibold uppercase text-muted-foreground">Custos</div>
        <div className="grid gap-2 sm:grid-cols-4">
          {num("valor_hora", "Motorista (R$/hora de rota)")}
          {num("diaria_minima", "Mínimo por rota (R$)")}
          {num("custo_km_desgaste", "Desgaste/manutenção (R$/km)", "Pneus, óleo, manutenção e depreciação")}
          {num("extras_rota", "Estacionamento por rota (R$) · pedágio é calculado na rota")}
        </div>
        {sim && <p className="rounded-md bg-muted/40 p-2 text-xs">Simulação · rota de 80 km e 5 h: combustível {brl(sim.combustivel)} ({nf(sim.litros, 1)} L) + desgaste {brl(sim.desgaste)} + motorista {brl(sim.motorista)} + extras {brl(sim.extras)} = <b>{brl(sim.total)}</b> ({brl(sim.porKm)}/km)</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setF(null)}>Voltar</Button><Button disabled={ocupado} onClick={() => void salvar()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar motorista</Button></div>
      </div>}
    </DialogContent>
  </Dialog>;
}
