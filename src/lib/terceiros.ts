// Rota própria com motorista terceiro: custo de cada rota a partir do veículo (consumo pelo motor/combustível,
// desgaste por km), da remuneração do motorista (hora, com mínimo por rota) e dos extras; capacidade de carga
// (kg e litros) para saber quantas entregas cabem por viagem; e a comparação com os Correios (Melhor Envio).
// Regras puras — sem rede.

export type Combustivel = "GASOLINA" | "ETANOL" | "DIESEL";
export type TipoVeiculo = "CARRO" | "UTILITARIO" | "VAN" | "MOTO";
export type Motorista = {
  id?: string; nome: string; telefone?: string | null; documento?: string | null; pix?: string | null;
  veiculo_modelo?: string | null; placa?: string | null; tipo_veiculo: TipoVeiculo; motor: string; combustivel: Combustivel;
  consumo_km_l: number; capacidade_kg: number; capacidade_litros: number;
  valor_hora: number; diaria_minima: number; custo_km_desgaste: number; extras_rota: number; ativo?: boolean; observacao?: string | null;
};
export type PrecosCombustivel = { gasolina: number; etanol: number; diesel: number; fonte?: string };
export const PRECOS_PADRAO: PrecosCombustivel = { gasolina: 6.35, etanol: 4.14, diesel: 7.22, fonte: "ANP · São Paulo (capital) · 15–21/11/2026" };

export const MOTORES = ["1.0", "1.3", "1.4", "1.5", "1.6", "1.8", "2.0", "2.2+", "moto 125-160"] as const;
export const ROT_TIPO: Record<TipoVeiculo, string> = { CARRO: "Carro de passeio", UTILITARIO: "Utilitário (Fiorino, Saveiro, Kangoo…)", VAN: "Van / furgão", MOTO: "Moto com baú" };

/** Consumo urbano estimado (km/l, carregado, gasolina) por motor e tipo. Etanol rende ~70% da gasolina. */
export function consumoSugerido(tipo: TipoVeiculo, motor: string, comb: Combustivel): number {
  if (tipo === "MOTO") return comb === "ETANOL" ? 24 : 34;
  const base: Record<string, number> = { "1.0": 11, "1.3": 10.3, "1.4": 10, "1.5": 9.8, "1.6": 9.3, "1.8": 8.6, "2.0": 8, "2.2+": 7.2 };
  let km = base[motor] ?? 9.5;
  if (tipo === "UTILITARIO") km -= 0.8;
  if (tipo === "VAN") km = comb === "DIESEL" ? 8.5 : km - 2.5;
  if (comb === "ETANOL") km *= 0.7;
  if (comb === "DIESEL" && tipo !== "VAN") km *= 1.15;
  return Math.round(km * 10) / 10;
}
/** Capacidade de carga típica por tipo (kg, litros úteis). */
export const CAPACIDADE_TIPICA: Record<TipoVeiculo, { kg: number; litros: number }> = {
  CARRO: { kg: 250, litros: 450 }, UTILITARIO: { kg: 600, litros: 2500 }, VAN: { kg: 1200, litros: 7000 }, MOTO: { kg: 25, litros: 90 },
};
export const DESGASTE_TIPICO: Record<TipoVeiculo, number> = { CARRO: 0.35, UTILITARIO: 0.45, VAN: 0.6, MOTO: 0.15 };

export function novoMotorista(): Motorista {
  return { nome: "", tipo_veiculo: "CARRO", motor: "1.0", combustivel: "GASOLINA", consumo_km_l: consumoSugerido("CARRO", "1.0", "GASOLINA"),
    capacidade_kg: CAPACIDADE_TIPICA.CARRO.kg, capacidade_litros: CAPACIDADE_TIPICA.CARRO.litros, valor_hora: 35, diaria_minima: 150,
    custo_km_desgaste: DESGASTE_TIPICO.CARRO, extras_rota: 0, ativo: true };
}

export const precoLitro = (p: PrecosCombustivel, c: Combustivel) => (c === "ETANOL" ? p.etanol : c === "DIESEL" ? p.diesel : p.gasolina);

export type CustoRota = { km: number; horas: number; litros: number; combustivel: number; desgaste: number; motorista: number; pedagio: number; extras: number; total: number; porKm: number };
/** Custo da rota: combustível (km ÷ consumo × preço) + desgaste (R$/km) + motorista (horas × R$/h, com mínimo) + pedágios + extras. */
export function custoRota(r: { km: number | null; duracao_min: number | null; pedagio?: number | null }, m: Motorista, p: PrecosCombustivel, viagens = 1): CustoRota {
  const km = Math.max(0, Number(r.km ?? 0)); const horas = Math.max(0, Number(r.duracao_min ?? 0)) / 60;
  const litros = m.consumo_km_l > 0 ? km / m.consumo_km_l : 0;
  const combustivel = litros * precoLitro(p, m.combustivel);
  const desgaste = km * m.custo_km_desgaste;
  const motorista = Math.max(m.diaria_minima, horas * m.valor_hora);
  const extras = m.extras_rota * Math.max(1, viagens);
  const pedagio = Math.max(0, Number(r.pedagio ?? 0));
  const total = combustivel + desgaste + motorista + pedagio + extras;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { km: r2(km), horas: Math.round(horas * 10) / 10, litros: Math.round(litros * 10) / 10, combustivel: r2(combustivel), desgaste: r2(desgaste), motorista: r2(motorista), pedagio: r2(pedagio), extras: r2(extras), total: r2(total), porKm: km ? r2(total / km) : 0 };
}

/** Quantas entregas cabem por viagem (o que acabar primeiro: peso ou volume). */
export function entregasPorViagem(m: Pick<Motorista, "capacidade_kg" | "capacidade_litros">, porEntrega: { kg: number; litros: number }) {
  const porPeso = porEntrega.kg > 0 ? Math.floor(m.capacidade_kg / porEntrega.kg) : Infinity;
  const porVol = porEntrega.litros > 0 ? Math.floor(m.capacidade_litros / porEntrega.litros) : Infinity;
  const n = Math.min(porPeso, porVol);
  return { n: Number.isFinite(n) ? Math.max(0, n) : 0, limitante: porVol <= porPeso ? "volume" : "peso" } as const;
}
/** Volume (litros) e peso de uma entrega: caixa A×L×C (cm) × volumes. */
export const cargaLitros = (altura: number, largura: number, comprimento: number, volumes = 1) => Math.round(((altura * largura * comprimento) / 1000) * volumes * 10) / 10;

/** Terceiro × Correios numa rota: quem sai mais barato e por quanto (referência = soma das cotações das entregas). */
export function compararCorreios(custo: number, correios: number | null, entregasCotadas: number, entregas: number) {
  if (correios == null || !entregasCotadas) return { veredito: "SEM_REFERENCIA" as const, diferenca: null, porEntregaTerceiro: entregas ? custo / entregas : null, porEntregaCorreios: null, cobertura: 0 };
  // se nem todas as entregas têm cotação, projeta a média para a rota inteira
  const correiosRota = entregasCotadas < entregas ? (correios / entregasCotadas) * entregas : correios;
  const diferenca = Math.round((correiosRota - custo) * 100) / 100;
  return { veredito: diferenca >= 0 ? ("TERCEIRO" as const) : ("CORREIOS" as const), diferenca, porEntregaTerceiro: custo / entregas, porEntregaCorreios: correiosRota / entregas, cobertura: entregasCotadas / entregas, correiosRota: Math.round(correiosRota * 100) / 100 };
}

export function lerMotorista(v: any): Motorista {
  const n = (x: unknown, d: number) => { const k = Number(String(x ?? "").replace(",", ".")); return Number.isFinite(k) && k >= 0 && String(x ?? "").trim() !== "" ? k : d; };
  const base = novoMotorista();
  const tipo: TipoVeiculo = ["CARRO", "UTILITARIO", "VAN", "MOTO"].includes(v?.tipo_veiculo) ? v.tipo_veiculo : "CARRO";
  const comb: Combustivel = ["GASOLINA", "ETANOL", "DIESEL"].includes(v?.combustivel) ? v.combustivel : "GASOLINA";
  return {
    ...base, ...(v?.id ? { id: v.id } : {}), nome: String(v?.nome ?? "").trim(), telefone: v?.telefone ?? null, documento: v?.documento ?? null, pix: v?.pix ?? null,
    veiculo_modelo: v?.veiculo_modelo ?? null, placa: v?.placa ? String(v.placa).toUpperCase() : null, tipo_veiculo: tipo, motor: String(v?.motor ?? "1.0"), combustivel: comb,
    consumo_km_l: n(v?.consumo_km_l, consumoSugerido(tipo, String(v?.motor ?? "1.0"), comb)), capacidade_kg: n(v?.capacidade_kg, CAPACIDADE_TIPICA[tipo].kg),
    capacidade_litros: n(v?.capacidade_litros, CAPACIDADE_TIPICA[tipo].litros), valor_hora: n(v?.valor_hora, 35), diaria_minima: n(v?.diaria_minima, 150),
    custo_km_desgaste: n(v?.custo_km_desgaste, DESGASTE_TIPICO[tipo]), extras_rota: n(v?.extras_rota, 0), ativo: v?.ativo !== false, observacao: v?.observacao ?? null,
  };
}
