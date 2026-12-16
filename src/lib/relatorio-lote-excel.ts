// Relatório gerencial da cotação em lote (Excel): quanto custa entregar o lote, por região e modalidade, com o frete
// (transportadora ou rota própria rateada pelas entregas) somado ao isopor e ao Gelo-X de cada entrega.
// Abas: Resumo · Por entrega · Rotas próprias · Dados da cotação (conferência).
import ExcelJS from "exceljs";

const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"-"';
const INT = "#,##0";
const KG = "#,##0.0";
const PCT = "0.0%";
const VERDE = "FF1F3A35", VERDE_CLARO = "FFE8F0EE", CINZA = "FFF4F4F2", BORDA = "FFD9D9D6";

export type EntregaRel = {
  linha: number; cliente: string; pedido: string; endereco: string; bairro: string; cidade: string; uf: string; cep: string;
  grupo: string; modal: "Transportadora" | "Rota própria"; servico: string; rota: number | null; seq: number | null; dia: string | null; motorista: string;
  item: string; qtd: number; volumes: number; peso: number; prazo: number | null;
  frete: number; isoporQtd: number; isopor: number; geloxQtd: number; gelox: number;
  cobrar: number | null; referencia: number | null; situacao: string;
};
export type RotaRel = { ordem: number; dia: string | null; motorista: string; regiao: string; entregas: number; km: number; horas: number;
  calculado: number; ajuste: number; custo: number; correios: number | null };
export type ParamsRel = { lote: string; numero: number | string; modo: string; geradoEm: Date; isoporCusto: number; geloxCusto: number; repassar: boolean;
  margemPct: number; freteFechado: number | null; rpa?: { liquido: number; bruto: number; iss: number; inss: number; irrf: number } | null; freteCalculado: number; metodoRateio: string; dados: Record<string, unknown>[] };

const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const r2 = (v: number) => Math.round(v * 100) / 100;
const rs$ = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function montarRelatorioLote(p: ParamsRel, ent: EntregaRel[], rotas: RotaRel[]) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Mágio — Cotação em lote"; wb.created = p.geradoEm;

  const cab = (row: ExcelJS.Row) => { row.font = { bold: true, color: { argb: "FFFFFFFF" } }; row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } }; row.alignment = { vertical: "middle", wrapText: true }; row.height = 32; };
  const total = (row: ExcelJS.Row) => { row.font = { bold: true }; row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE_CLARO } }; row.eachCell({ includeEmpty: true }, (c) => { c.border = { top: { style: "thin", color: { argb: VERDE } } }; }); };
  const titulo = (ws: ExcelJS.Worksheet, txt: string, sub: string) => {
    ws.getCell("A1").value = txt; ws.getCell("A1").font = { bold: true, size: 16, color: { argb: VERDE } };
    ws.getCell("A2").value = sub; ws.getCell("A2").font = { color: { argb: "FF6B6B66" } };
  };

  // ---------- Aba 1: Resumo ----------
  const rs = wb.addWorksheet("Resumo", { views: [{ showGridLines: false }] });
  rs.columns = [{ width: 38 }, { width: 11 }, { width: 10 }, { width: 15 }, { width: 13 }, { width: 13 }, { width: 16 }, { width: 14 }, { width: 10 }, { width: 15 }, { width: 15 }, { width: 15 }];
  titulo(rs, `Custo logístico · ${p.lote}`, `Lote #${p.numero} · ${p.modo} · gerado em ${p.geradoEm.toLocaleString("pt-BR")}`);

  const custoTotal = r2(ent.reduce((s, e) => s + e.frete + e.isopor + e.gelox, 0));
  const nEnt = ent.length;
  const kpis: [string, number, string][] = [
    ["Entregas", nEnt, INT],
    ["Custo logístico total (frete + isopor + Gelo-X)", custoTotal, MOEDA],
    ["Custo médio por entrega", nEnt ? r2(custoTotal / nEnt) : 0, MOEDA],
    ["Frete de transporte", r2(ent.reduce((s, e) => s + e.frete, 0)), MOEDA],
    ["Embalagem térmica (isopor + Gelo-X)", r2(ent.reduce((s, e) => s + e.isopor + e.gelox, 0)), MOEDA],
    ["A cobrar dos clientes", r2(ent.reduce((s, e) => s + (e.cobrar ?? 0), 0)), MOEDA],
  ];
  let r = 4;
  for (const [k, v, f] of kpis) {
    rs.getCell(r, 1).value = k; rs.getCell(r, 1).font = { color: { argb: "FF4A4A45" } };
    const c = rs.getCell(r, 2); c.value = v; c.numFmt = f; c.font = { bold: true, size: 12 }; rs.mergeCells(r, 2, r, 3); r++;
  }
  r++;

  // custo por região e modalidade (fórmulas sobre a aba Por entrega)
  rs.getCell(r, 1).value = "Custo por região e modalidade"; rs.getCell(r, 1).font = { bold: true, size: 12, color: { argb: VERDE } }; r++;
  const hdr = ["Região · modalidade", "Entregas", "Volumes", "Frete transporte", "Isopor", "Gelo-X", "Custo total", "Custo / entrega", "% do custo", "A cobrar", "Ref. Correios", "Economia vs Correios"];
  const h = rs.getRow(r); h.values = hdr; cab(h); const hRow = r; r++;
  const grupos: [string, string][] = [];
  for (const e of ent) if (!grupos.some(([g, m]) => g === e.grupo && m === e.modal)) grupos.push([e.grupo, e.modal]);
  const ordemG = ["Fora do estado de SP", "Interior de SP (fora da Grande SP)", "Grande SP (rota própria)"];
  grupos.sort((a, b) => ordemG.indexOf(a[0]) - ordemG.indexOf(b[0]) || a[1].localeCompare(b[1]));
  // colunas da aba Por entrega usadas nas fórmulas
  const N = ent.length + 1; // última linha de dados
  const E = (c: string) => `'Por entrega'!$${c}$2:$${c}$${N}`;
  const primeira = r;
  for (const [g, m] of grupos) {
    const crit = `${E("F")},"${g}",${E("G")},"${m}"`;
    const row = rs.getRow(r);
    row.values = [`${g.replace(" (rota própria)", "").replace(" (fora da Grande SP)", "")} · ${m}`,
      { formula: `COUNTIFS(${crit})` }, { formula: `SUMIFS(${E("N")},${crit})` }, { formula: `SUMIFS(${E("P")},${crit})` },
      { formula: `SUMIFS(${E("Q")},${crit})` }, { formula: `SUMIFS(${E("R")},${crit})` }, { formula: `D${r}+E${r}+F${r}` },
      { formula: `IF(B${r}=0,0,G${r}/B${r})` }, null,
      { formula: `SUMIFS(${E("T")},${crit})` }, m === "Rota própria" ? { formula: `SUMIFS(${E("U")},${crit})` } : null,
      m === "Rota própria" ? { formula: `K${r}-D${r}` } : null] as any;
    r++;
  }
  const ultima = r - 1;
  const tr = rs.getRow(r);
  tr.values = ["Total", ...["B", "C", "D", "E", "F", "G"].map((c) => ({ formula: `SUM(${c}${primeira}:${c}${ultima})` })), { formula: `IF(B${r}=0,0,G${r}/B${r})` }, { formula: `IF(G${r}=0,0,1)` },
    { formula: `SUM(J${primeira}:J${ultima})` }, { formula: `SUM(K${primeira}:K${ultima})` }, { formula: `SUM(L${primeira}:L${ultima})` }] as any;
  total(tr); const totRow = r;
  for (let k = primeira; k <= ultima; k++) rs.getCell(k, 9).value = { formula: `IF($G$${totRow}=0,0,G${k}/$G$${totRow})` } as any;
  for (let k = hRow + 1; k <= totRow; k++) {
    rs.getCell(k, 2).numFmt = INT; rs.getCell(k, 3).numFmt = INT; for (const c of [4, 5, 6, 7, 8, 10, 11, 12]) rs.getCell(k, c).numFmt = MOEDA; rs.getCell(k, 9).numFmt = PCT;
    if (k < totRow) rs.getRow(k).eachCell({ includeEmpty: true }, (c) => { c.border = { bottom: { style: "hair", color: { argb: BORDA } } }; });
  }
  r += 2;

  // embalagem térmica por item
  rs.getCell(r, 1).value = "Embalagem térmica por item"; rs.getCell(r, 1).font = { bold: true, size: 12, color: { argb: VERDE } }; r++;
  const he = rs.getRow(r); he.values = ["Item", "Entregas", "Volumes", "Isopor (un.)", "Isopor R$", "Gelo-X (un.)", "Gelo-X R$", "Total embalagem"]; cab(he); r++;
  const itens = [...new Set(ent.map((e) => e.item))];
  const pe = r;
  for (const it of itens) {
    const xs = ent.filter((e) => e.item === it);
    rs.getRow(r).values = [it, xs.length, xs.reduce((s, e) => s + e.volumes, 0), xs.reduce((s, e) => s + e.isoporQtd, 0), r2(xs.reduce((s, e) => s + e.isopor, 0)),
      xs.reduce((s, e) => s + e.geloxQtd, 0), r2(xs.reduce((s, e) => s + e.gelox, 0)), { formula: `E${r}+G${r}` }] as any; r++;
  }
  const te = rs.getRow(r); te.values = ["Total", ...["B", "C", "D", "E", "F", "G", "H"].map((c) => ({ formula: `SUM(${c}${pe}:${c}${r - 1})` }))] as any; total(te);
  for (let k = pe; k <= r; k++) { for (const c of [2, 3, 4, 6]) rs.getCell(k, c).numFmt = INT; for (const c of [5, 7, 8]) rs.getCell(k, c).numFmt = MOEDA; }
  r += 2;

  // premissas
  rs.getCell(r, 1).value = "Premissas"; rs.getCell(r, 1).font = { bold: true, size: 12, color: { argb: VERDE } }; r++;
  const prem: [string, string][] = [
    ["Isopor", `${rs$(p.isoporCusto)} por volume (itens com isopor)`],
    ["Gelo-X", `${rs$(p.geloxCusto)} por unidade (unidades por volume conforme o item)`],
    ["Transportadora", `frete escolhido na cotação${p.repassar ? "; isopor e Gelo-X repassados no valor a cobrar" : "; isopor e Gelo-X não repassados ao cliente"}${p.margemPct ? `; margem de ${p.margemPct}%` : ""}`],
    ["Rota própria", p.freteFechado != null
      ? `frete fechado de ${rs$(p.freteFechado)} (calculado ${rs$(p.freteCalculado)}; a diferença foi distribuída entre as rotas na proporção do custo de cada uma)`
      : `custo calculado das rotas (${rs$(p.freteCalculado)})`],
    ...(p.rpa ? [["Pagamento por RPA", `motoristas recebem ${rs$(p.rpa.liquido)} líquidos; a Mágio paga ${rs$(p.rpa.bruto)} de bruto (ISS ${rs$(p.rpa.iss)} · INSS ${rs$(p.rpa.inss)}${p.rpa.irrf ? ` · IRRF ${rs$(p.rpa.irrf)}` : ""}), que é o frete fechado`] as [string, string]] : []),
    ["Rateio da rota própria", `custo de cada rota dividido pelas suas entregas — ${p.metodoRateio}; esse é o frete real da entrega e a base do valor a cobrar (com margem${p.repassar ? " e embalagem" : ""}, como na transportadora)`],
    ["Ref. Correios", "o que as entregas de rota própria custariam pelos Correios (Melhor Envio), só para comparação; a economia compara com o frete da rota (a embalagem é a mesma nos dois casos)"],
  ];
  for (const [k, v] of prem) { rs.getCell(r, 1).value = k; rs.getCell(r, 1).font = { bold: true }; rs.getCell(r, 2).value = v; rs.mergeCells(r, 2, r, 12); r++; }

  // ---------- Aba 2: Por entrega ----------
  const pe2 = wb.addWorksheet("Por entrega", { views: [{ state: "frozen", ySplit: 1, xSplit: 2 }] });
  pe2.columns = [
    { header: "Linha", width: 6 }, { header: "Cliente", width: 24 }, { header: "Pedido", width: 11 }, { header: "Cidade", width: 18 }, { header: "UF", width: 5 },
    { header: "Região", width: 22 }, { header: "Modalidade", width: 14 }, { header: "Serviço / rota", width: 26 }, { header: "Dia", width: 11 }, { header: "Rota", width: 6 }, { header: "Parada", width: 7 },
    { header: "Item", width: 16 }, { header: "Qtd", width: 5 }, { header: "Volumes", width: 8 }, { header: "Peso (kg)", width: 9 },
    { header: "Frete transporte", width: 13 }, { header: "Isopor", width: 10 }, { header: "Gelo-X", width: 10 }, { header: "Custo total da entrega", width: 13 },
    { header: "A cobrar do cliente", width: 13 }, { header: "Ref. Correios", width: 12 }, { header: "Prazo (dias)", width: 8 }, { header: "Endereço", width: 34 }, { header: "Bairro", width: 18 }, { header: "CEP", width: 10 }, { header: "Situação", width: 11 },
  ];
  cab(pe2.getRow(1));
  ent.forEach((e, k) => {
    const row = pe2.addRow([e.linha, e.cliente, e.pedido, e.cidade, e.uf, e.grupo, e.modal, e.servico, dataBR(e.dia), e.rota, e.seq, e.item, e.qtd, e.volumes, e.peso,
      e.frete, e.isopor, e.gelox, null, e.cobrar, e.referencia, e.prazo, e.endereco, e.bairro, e.cep, e.situacao]);
    row.getCell(19).value = { formula: `P${k + 2}+Q${k + 2}+R${k + 2}` } as any;
    if (k % 2) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CINZA } };
  });
  const tp = pe2.addRow(["Total", `${ent.length} entregas`, "", "", "", "", "", "", "", "", "", "", { formula: `SUM(M2:M${N})` }, { formula: `SUM(N2:N${N})` }, { formula: `SUM(O2:O${N})` },
    ...["P", "Q", "R", "S", "T", "U"].map((c) => ({ formula: `SUM(${c}2:${c}${N})` }))] as any);
  total(tp);
  for (const c of [16, 17, 18, 19, 20, 21]) pe2.getColumn(c).numFmt = MOEDA;
  pe2.getColumn(15).numFmt = KG; pe2.getColumn(19).font = { bold: true };
  tp.getCell(19).font = { bold: true };
  pe2.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 26 } };

  // ---------- Aba 3: Rotas próprias ----------
  if (rotas.length) {
    const ro = wb.addWorksheet("Rotas próprias", { views: [{ state: "frozen", ySplit: 1 }] });
    ro.columns = [{ header: "Rota", width: 6 }, { header: "Dia", width: 11 }, { header: "Motorista", width: 13 }, { header: "Região", width: 28 }, { header: "Entregas", width: 9 },
      { header: "Km", width: 9 }, { header: "Horas", width: 7 }, { header: "Custo calculado", width: 13 }, { header: "Ajuste ao frete fechado", width: 13 }, { header: "Frete da rota", width: 13 },
      { header: "Isopor", width: 10 }, { header: "Gelo-X", width: 10 }, { header: "Custo total", width: 13 }, { header: "Custo / entrega", width: 12 }, { header: "Ref. Correios", width: 12 }, { header: "Economia vs Correios", width: 13 }];
    cab(ro.getRow(1));
    rotas.forEach((x, k) => {
      const i = k + 2; const crit = `${E("J")},${x.ordem},${E("G")},"Rota própria"`;
      ro.addRow([x.ordem, dataBR(x.dia), x.motorista, x.regiao, x.entregas, x.km, x.horas, x.calculado, x.ajuste, { formula: `H${i}+I${i}` },
        { formula: `SUMIFS(${E("Q")},${crit})` }, { formula: `SUMIFS(${E("R")},${crit})` }, { formula: `J${i}+K${i}+L${i}` }, { formula: `IF(E${i}=0,0,M${i}/E${i})` },
        x.correios, x.correios != null ? { formula: `O${i}-J${i}` } : null] as any);
    });
    const n2 = rotas.length + 1;
    const t3 = ro.addRow(["Total", "", "", "", ...["E", "F", "G", "H", "I", "J", "K", "L", "M"].map((c) => ({ formula: `SUM(${c}2:${c}${n2})` })), { formula: `IF(E${n2 + 1}=0,0,M${n2 + 1}/E${n2 + 1})` },
      { formula: `SUM(O2:O${n2})` }, { formula: `SUM(P2:P${n2})` }] as any);
    total(t3);
    ro.getColumn(6).numFmt = KG; ro.getColumn(7).numFmt = "0.0"; for (const c of [8, 9, 10, 11, 12, 13, 14, 15, 16]) ro.getColumn(c).numFmt = MOEDA;
  }

  // ---------- Aba 4: Dados da cotação ----------
  if (p.dados.length) {
    const dd = wb.addWorksheet("Dados da cotação", { views: [{ state: "frozen", ySplit: 1 }] });
    const ks = Object.keys(p.dados[0]);
    dd.columns = ks.map((k) => ({ header: k, width: Math.min(40, Math.max(8, k.length + 2)) }));
    cab(dd.getRow(1));
    for (const d of p.dados) dd.addRow(ks.map((k) => d[k] as ExcelJS.CellValue));
    dd.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ks.length } };
  }
  wb.eachSheet((ws) => { ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
  return wb.xlsx.writeBuffer();
}
