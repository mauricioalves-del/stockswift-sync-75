// Calculadora de RPA (Recibo de Pagamento a Autônomo) para o frete da rota própria.
// Parte do valor líquido combinado com o(s) motorista(s) e acha o rendimento bruto (o que a Mágio paga),
// com as mesmas regras do ERP: ISS arredondado ao centavo, INSS (11%, até o teto) truncado no centavo, IRRF informado.
// O bruto calculado é gravado como frete fechado do lote (parametros.rota_fechado) e rateado entre as rotas.
// Ex.: líquido R$ 2.300,00 · ISS 5% · INSS 11% → bruto R$ 2.738,08 (ISS R$ 136,90 · INSS R$ 301,18).

/** Teto do INSS em 2026 (R$ 8.475,55): o INSS do autônomo (11%) para no teto. */
export const TETO_INSS_2026 = 8475.55;

export type ParamsRpa = { issPct: number; inssPct: number; irrf: number; tetoInss?: number };
export type ResultadoRpa = { bruto: number; iss: number; inss: number; irrf: number; liquido: number };
export const RPA_PADRAO: ParamsRpa = { issPct: 5, inssPct: 11, irrf: 0, tetoInss: TETO_INSS_2026 };

const c2 = (v: number) => Math.round(v * 100);

/** Descontos e líquido de um RPA a partir do bruto (em reais). */
export function rpaDoBruto(bruto: number, p: ParamsRpa = RPA_PADRAO): ResultadoRpa {
  const b = c2(bruto);
  const iss = Math.round((b * p.issPct) / 100);
  const baseInss = Math.min(b, c2(p.tetoInss ?? TETO_INSS_2026));
  const inss = Math.floor((baseInss * p.inssPct) / 100 + 1e-6);
  const irrf = c2(p.irrf || 0);
  return { bruto: b / 100, iss: iss / 100, inss: inss / 100, irrf: irrf / 100, liquido: (b - iss - inss - irrf) / 100 };
}

/** Menor bruto cujo líquido chega ao valor combinado. */
export function rpaDoLiquido(liquido: number, p: ParamsRpa = RPA_PADRAO): ResultadoRpa {
  const alvo = c2(liquido);
  if (!(alvo > 0)) return { bruto: 0, iss: 0, inss: 0, irrf: 0, liquido: 0 };
  const taxa = 1 - (p.issPct + p.inssPct) / 100;
  // estimativa acima do necessário, depois desce centavo a centavo enquanto o líquido continua atingindo o alvo
  let b = Math.ceil((alvo + c2(p.irrf || 0)) / Math.max(0.01, taxa)) + 5;
  const liq = (x: number) => c2(rpaDoBruto(x / 100, p).liquido);
  while (liq(b) < alvo) b += 1;               // teto do INSS pode exigir subir
  while (b > 1 && liq(b - 1) >= alvo) b -= 1;
  return rpaDoBruto(b / 100, p);
}

/** RPA guardado no lote (parametros.rota_rpa). */
export type RpaLote = { liquido: number; iss_pct: number; inss_pct: number; irrf: number };
export function lerRpaLote(par: any): RpaLote | null {
  const r = par?.rota_rpa; const l = Number(r?.liquido);
  if (!r || !(l > 0)) return null;
  return { liquido: l, iss_pct: Number(r.iss_pct ?? 5), inss_pct: Number(r.inss_pct ?? 11), irrf: Number(r.irrf ?? 0) };
}
export const paramsDoRpa = (r: RpaLote): ParamsRpa => ({ issPct: r.iss_pct, inssPct: r.inss_pct, irrf: r.irrf, tetoInss: TETO_INSS_2026 });
