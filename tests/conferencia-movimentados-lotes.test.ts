import { expect, test } from "bun:test";
import { enderecoNovo, lotesDivergentes, lotesDoSku, totalLotes } from "../src/lib/conferencia-movimentados-lotes";

const estoque = [
  { id_produto: "05004003", lote: "L2", quantidade: 200, data_validade: "2027-05-01" },
  { id_produto: "5004003", lote: "L1", quantidade: 161, data_validade: "2027-01-10" },
  { id_produto: "5004003", lote: "L0", quantidade: 0, data_validade: "2026-12-01" },
  { id_produto: "9999", lote: "X", quantidade: 5 },
];
const wms = [
  { codigo_produto: "05004003", lote: "L1", endereco: "K4", quantidade: 161 },
  { codigo_produto: "05004003", lote: "L1", endereco: "D5", quantidade: 0 },
  { codigo_produto: "05004003", lote: "L9", endereco: "A1", quantidade: 3 },
];

test("Lotes da composição: sistema + WMS, FEFO, com endereço sugerido", () => {
  const l = lotesDoSku("5004003", estoque, wms);
  expect(l.map((x) => x.lote)).toEqual(["L1", "L2", "L9"]);
  expect(l[0]).toMatchObject({ sistema: 161, endereco: "K4", enderecosWms: ["K4", "D5"] });
  expect(l[2]).toMatchObject({ sistema: 0, endereco: "A1" });
});

test("Total por lote e divergências por lote", () => {
  const l = lotesDoSku("5004003", estoque, wms);
  expect(totalLotes(l)).toBeNull();
  l[0].contagem = 160; l[1].contagem = 200;
  expect(totalLotes(l)).toBe(360);
  expect(lotesDivergentes(l)).toEqual([{ lote: "L1", endereco: "K4", sistema: 161, contagem: 160, diferenca: -1 }]);
});

test("Endereço novo é o que não está no mapeamento", () => {
  const conhecidos = new Set(["K4", "D5"]);
  expect(enderecoNovo("k4", conhecidos)).toBe(false);
  expect(enderecoNovo("Z9", conhecidos)).toBe(true);
  expect(enderecoNovo(" ", conhecidos)).toBe(false);
});
