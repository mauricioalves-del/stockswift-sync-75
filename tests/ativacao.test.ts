import { expect, test } from "bun:test";
import { chaveSku, consumoEvento, prepararPerfis, resumoConferencia, situacaoSla, sugestaoPerfil, type Produto } from "../src/lib/ativacao";

const cat = new Map<string, Produto>([["5004058", { sku: "05004058", descricao: "Barra ES Intenso Praliné de Avelã 80g", unidade: "UN" }]]);

test("Planilha de perfis: resolve o código nativo, valida perfil, quantidade e repetidos", () => {
  const ls = prepararPerfis([
    { Perfil: "p", SKU: "5004058", Quantidade: "12" },
    { Perfil: "P", SKU: "05004058", Quantidade: "3" },
    { Perfil: "X", SKU: "999", Quantidade: "0" },
    { "Perfil do evento": "G", Código: "123", Qtd: "1,5", Produto: "Item novo" },
  ], cat);
  expect(ls[0]).toMatchObject({ perfil: "P", sku: "05004058", descricao: "Barra ES Intenso Praliné de Avelã 80g", quantidade: 12, erros: [] });
  expect(ls[1].erros).toContain("SKU repetido no mesmo perfil");
  expect(ls[2].erros).toEqual(["perfil deve ser P, M ou G", "quantidade deve ser maior que zero"]);
  expect(ls[3]).toMatchObject({ perfil: "G", sku: "123", quantidade: 1.5, descricao: "Item novo", aviso: "SKU fora do estoque do sistema" });
});

test("Sugestão do perfil desconta o saldo do almox rotativo", () => {
  expect(sugestaoPerfil(20, 8)).toBe(12);
  expect(sugestaoPerfil(5, 9)).toBe(0);
  expect(sugestaoPerfil(5, -2)).toBe(5);
  expect(chaveSku(" 0050308015 ")).toBe("50308015");
});

test("SLA de 3 dias", () => {
  expect(situacaoSla({ prazo_entrega: "2026-12-11", status: "ABERTO" }, "2026-12-20", "2026-12-12").t).toMatch(/Atrasado/);
  expect(situacaoSla({ prazo_entrega: "2026-12-11", status: "APROVADO" }, "2026-12-10", "2026-12-09").t).toMatch(/Evento antes do SLA/);
  expect(situacaoSla({ prazo_entrega: "2026-12-11", status: "ENVIADO", enviado_em: "2026-12-10T15:00:00Z" }, "2026-12-20", "2026-12-12").t).toBe("Expedido no SLA");
});

test("Conferências: diferença do recebimento e consumo do evento", () => {
  const r = resumoConferencia([{ sku: "1", descricao: "a", referencia: 10, contada: 9 }, { sku: "2", descricao: "b", referencia: 5, contada: 5 }, { sku: "3", descricao: "c", referencia: 2, contada: null }]);
  expect(r).toEqual({ contados: 2, pendentes: 1, divergentes: 1, diferenca: -1 });
  expect(consumoEvento(30, 7)).toBe(23);
  expect(consumoEvento(3, 7)).toBe(0);
});
