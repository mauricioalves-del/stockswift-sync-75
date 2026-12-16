// Excel do rateio da rota própria: custo por entrega (rateado), resumo por rota, por motorista e pedágios.
import ExcelJS from "exceljs";
import { ROT_RATEIO, type MetodoRateio, type RateioItem } from "./rateio-rota";

const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"-"';
const KM = '#,##0.0';
const PCT = '0.0%';
export type LinhaRota = { ordem: number; dia: string | null; motorista: string; regiao: string; entregas: number; paradas: number; km: number; kmVolta: number | null; horas: number;
  combustivel: number; desgaste: number; maoDeObra: number; pedagio: number; extras: number; nelson: number; ajuste: number; total: number; correios: number | null; cotadas: number };
export type LinhaEntrega = { rota: LinhaRota; item: any; r: RateioItem };
export type LinhaPedagio = { rota: number; n: number; nome: string; operador: string | null; volta: boolean; valor: number | null };

const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
export async function montarExcelRateio(p: { lote: string; metodo: MetodoRateio; rotas: LinhaRota[]; entregas: LinhaEntrega[]; pedagios: LinhaPedagio[]; geradoEm: Date }) {
  const wb = new ExcelJS.Workbook(); wb.creator = "Mágio — Rota própria"; wb.created = p.geradoEm;
  function aba(nome: string, cols: { h: string; w: number; fmt?: string }[], linhas: ExcelJS.CellValue[][], totais?: ExcelJS.CellValue[]) {
    const ws = wb.addWorksheet(nome, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = cols.map((c) => ({ header: c.h, width: c.w, style: c.fmt ? { numFmt: c.fmt } : {} }));
    const h = ws.getRow(1); h.font = { bold: true, color: { argb: "FFFFFFFF" } }; h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3A35" } }; h.alignment = { vertical: "middle", wrapText: true }; h.height = 30;
    for (const l of linhas) ws.addRow(l);
    if (totais) { const t = ws.addRow(totais); t.font = { bold: true }; t.border = { top: { style: "thin" } }; }
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    return ws;
  }
  const soma = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

  // 1) custo por entrega
  const ent = p.entregas;
  aba("Custo por entrega", [
    { h: "Rota", w: 6 }, { h: "Dia", w: 11 }, { h: "Motorista", w: 12 }, { h: "Região", w: 18 }, { h: "Parada", w: 7 }, { h: "Pedidos na parada", w: 9 }, { h: "Previsto", w: 8 },
    { h: "Linha", w: 6 }, { h: "Cliente", w: 24 }, { h: "Pedido", w: 12 }, { h: "Endereço", w: 34 }, { h: "Bairro", w: 18 }, { h: "Cidade", w: 16 }, { h: "CEP", w: 10 },
    { h: "Km da fábrica (ida e volta)", w: 11, fmt: KM }, { h: "Participação no custo da rota", w: 11, fmt: PCT },
    { h: "Combustível", w: 12, fmt: MOEDA }, { h: "Desgaste", w: 11, fmt: MOEDA }, { h: "Motorista (horas)", w: 12, fmt: MOEDA }, { h: "Pedágio", w: 11, fmt: MOEDA }, { h: "Extras", w: 10, fmt: MOEDA }, { h: "Nelson (km × tarifa)", w: 12, fmt: MOEDA }, { h: "Ajuste ao frete fechado", w: 12, fmt: MOEDA },
    { h: "Custo da entrega", w: 13, fmt: MOEDA }, { h: "Correios (ref.)", w: 12, fmt: MOEDA }, { h: "Economia vs Correios", w: 13, fmt: MOEDA }, { h: "Situação", w: 13 }, { h: "Recebido por", w: 18 },
  ], ent.map(({ rota, item: i, r }) => [rota.ordem, dataBR(rota.dia), rota.motorista, rota.regiao, r.parada || null, r.pedidosNaParada, i.rota_eta ?? "", i.linha, i.cliente ?? "", i.pedido ?? "",
    [i.endereco, i.numero, i.complemento].filter(Boolean).join(", "), i.bairro ?? "", i.cidade ?? "", i.cep ?? "", r.kmIdaVolta, r.peso,
    r.partes.combustivel ?? 0, r.partes.desgaste ?? 0, r.partes.motorista ?? 0, r.partes.pedagio ?? 0, r.partes.extras ?? 0, r.partes.nelson ?? 0, r.partes.ajuste ?? 0, r.total,
    i.escolha_preco != null ? Number(i.escolha_preco) : null, i.escolha_preco != null ? Math.round((Number(i.escolha_preco) - r.total) * 100) / 100 : null,
    i.entrega_status === "ENTREGUE" ? "Entregue" : i.entrega_status === "NAO_ENTREGUE" ? "Não entregue" : "Pendente", i.entrega_recebedor ?? ""]),
  ["TOTAL", "", "", "", "", "", "", "", `${ent.length} entregas`, "", "", "", "", "", null, null,
    soma(ent.map((x) => x.r.partes.combustivel ?? 0)), soma(ent.map((x) => x.r.partes.desgaste ?? 0)), soma(ent.map((x) => x.r.partes.motorista ?? 0)), soma(ent.map((x) => x.r.partes.pedagio ?? 0)),
    soma(ent.map((x) => x.r.partes.extras ?? 0)), soma(ent.map((x) => x.r.partes.nelson ?? 0)), soma(ent.map((x) => x.r.partes.ajuste ?? 0)), soma(ent.map((x) => x.r.total)),
    soma(ent.filter((x) => x.item.escolha_preco != null).map((x) => Number(x.item.escolha_preco))), soma(ent.filter((x) => x.item.escolha_preco != null).map((x) => Number(x.item.escolha_preco) - x.r.total)), "", ""]);

  // 2) resumo por rota
  const rs = p.rotas;
  aba("Resumo por rota", [
    { h: "Rota", w: 6 }, { h: "Dia", w: 11 }, { h: "Motorista", w: 12 }, { h: "Região", w: 22 }, { h: "Entregas", w: 9 }, { h: "Paradas", w: 8 }, { h: "Km total", w: 10, fmt: KM }, { h: "Km da volta", w: 9, fmt: KM }, { h: "Horas", w: 7, fmt: "0.0" },
    { h: "Combustível", w: 12, fmt: MOEDA }, { h: "Desgaste", w: 11, fmt: MOEDA }, { h: "Motorista (horas)", w: 12, fmt: MOEDA }, { h: "Pedágio", w: 11, fmt: MOEDA }, { h: "Extras", w: 10, fmt: MOEDA }, { h: "Nelson (km × tarifa)", w: 12, fmt: MOEDA }, { h: "Ajuste ao frete fechado", w: 12, fmt: MOEDA },
    { h: "Custo da rota", w: 13, fmt: MOEDA }, { h: "Custo por entrega", w: 12, fmt: MOEDA }, { h: "Custo por km", w: 10, fmt: MOEDA }, { h: "Correios (ref.)", w: 12, fmt: MOEDA }, { h: "Economia vs Correios", w: 13, fmt: MOEDA },
  ], rs.map((r) => [r.ordem, dataBR(r.dia), r.motorista, r.regiao, r.entregas, r.paradas, r.km, r.kmVolta, r.horas, r.combustivel, r.desgaste, r.maoDeObra, r.pedagio, r.extras, r.nelson, r.ajuste, r.total,
    r.entregas ? Math.round((r.total / r.entregas) * 100) / 100 : null, r.km ? Math.round((r.total / r.km) * 100) / 100 : null, r.correios, r.correios != null ? Math.round((r.correios - r.total) * 100) / 100 : null]),
  ["TOTAL", "", "", "", rs.reduce((a, r) => a + r.entregas, 0), rs.reduce((a, r) => a + r.paradas, 0), soma(rs.map((r) => r.km)), soma(rs.map((r) => r.kmVolta ?? 0)), soma(rs.map((r) => r.horas)),
    soma(rs.map((r) => r.combustivel)), soma(rs.map((r) => r.desgaste)), soma(rs.map((r) => r.maoDeObra)), soma(rs.map((r) => r.pedagio)), soma(rs.map((r) => r.extras)), soma(rs.map((r) => r.nelson)), soma(rs.map((r) => r.ajuste)), soma(rs.map((r) => r.total)),
    rs.reduce((a, r) => a + r.entregas, 0) ? Math.round((soma(rs.map((r) => r.total)) / rs.reduce((a, r) => a + r.entregas, 0)) * 100) / 100 : null,
    soma(rs.map((r) => r.km)) ? Math.round((soma(rs.map((r) => r.total)) / soma(rs.map((r) => r.km))) * 100) / 100 : null,
    soma(rs.map((r) => r.correios ?? 0)), soma(rs.filter((r) => r.correios != null).map((r) => r.correios! - r.total))]);

  // 3) por motorista
  const mots = [...new Set(rs.map((r) => r.motorista))].map((m) => { const x = rs.filter((r) => r.motorista === m); const e = x.reduce((a, r) => a + r.entregas, 0); const t = soma(x.map((r) => r.total));
    return [m, x.length, new Set(x.map((r) => r.dia)).size, e, soma(x.map((r) => r.km)), soma(x.map((r) => r.horas)), soma(x.map((r) => r.pedagio)), t, e ? Math.round((t / e) * 100) / 100 : null]; });
  aba("Por motorista", [{ h: "Motorista", w: 14 }, { h: "Rotas", w: 7 }, { h: "Dias", w: 6 }, { h: "Entregas", w: 9 }, { h: "Km", w: 10, fmt: KM }, { h: "Horas", w: 8, fmt: "0.0" }, { h: "Pedágio", w: 11, fmt: MOEDA }, { h: "Custo", w: 13, fmt: MOEDA }, { h: "Custo por entrega", w: 12, fmt: MOEDA }], mots);

  // 4) pedágios
  aba("Pedágios", [{ h: "Rota", w: 6 }, { h: "Nº", w: 5 }, { h: "Praça", w: 34 }, { h: "Operador", w: 22 }, { h: "Trecho", w: 16 }, { h: "Valor (carro)", w: 12, fmt: MOEDA }],
    p.pedagios.map((x) => [x.rota, x.n, x.nome, x.operador ?? "", x.volta ? "Volta à fábrica" : "Ida / entregas", x.valor]),
    ["TOTAL", "", `${p.pedagios.length} passagens`, "", "", soma(p.pedagios.map((x) => x.valor ?? 0))]);

  // 5) como foi calculado
  const ws = wb.addWorksheet("Como ler");
  [[`Lote: ${p.lote}`], [`Gerado em: ${p.geradoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`], [`Rateio: ${ROT_RATEIO[p.metodo]}`], [""],
    ["Custo da rota = combustível + desgaste + motorista (horas) + pedágio + extras, saindo da fábrica e voltando a ela depois da última entrega (Nelson: km × tarifa + pedágio). Com frete fechado, a diferença para o calculado entra como \"Ajuste ao frete fechado\", distribuída entre as rotas na proporção do custo calculado de cada uma."],
    [p.metodo === "DISTANCIA" ? "Cada parada paga em proporção à distância de ida e volta da fábrica até ela (mínimo 1 km); pedidos no mesmo endereço dividem a parada em partes iguais." : "Todas as entregas da rota pagam o mesmo valor."],
    ["Cada componente do custo é rateado do mesmo jeito; os centavos são acertados para a soma das entregas bater com o custo da rota."],
    ["Correios (ref.) = cotação do Melhor Envio usada como referência; economia positiva = rota própria mais barata."]].forEach((l) => ws.addRow(l));
  ws.getColumn(1).width = 120; ws.getRow(1).font = { bold: true, size: 13 };
  return wb.xlsx.writeBuffer();
}
