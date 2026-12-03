import { describe, expect, it } from "bun:test";
import { filtrarDetalhesBaixas } from "../src/lib/investimento-detalhes";

const linhas = [
  { id: "1", codigo_produto: "05004003", descricao: "Caixa de Bombons M", motivoNome: "Cortesia", id_local: "Alm_SP_Fabrica" },
  { id: "2", codigo_produto: "05004148", descricao: "Caixa de Bombons M (14 bombons)", motivoNome: "Degustação", id_local: "Alm_SP_Processo" },
  { id: "3", codigo_produto: "05104020", descricao: "Bombom ao Leite", motivoNome: "Cortesia", id_local: null },
];

const filtros = { motivo: "TODOS", almoxarifado: "TODOS", busca: "" };

describe("filtros da janela de detalhes das baixas", () => {
  it("filtra pelo motivo operacional", () => {
    expect(filtrarDetalhesBaixas(linhas, { ...filtros, motivo: "Degustação" }).map((l) => l.id)).toEqual(["2"]);
  });

  it("filtra pelo almoxarifado, inclusive quando não informado", () => {
    expect(filtrarDetalhesBaixas(linhas, { ...filtros, almoxarifado: "Alm_SP_Fabrica" }).map((l) => l.id)).toEqual(["1"]);
    expect(filtrarDetalhesBaixas(linhas, { ...filtros, almoxarifado: "Não informado" }).map((l) => l.id)).toEqual(["3"]);
  });

  it("busca por SKU ou produto sem diferenciar acentos", () => {
    expect(filtrarDetalhesBaixas(linhas, { ...filtros, busca: "05004003" }).map((l) => l.id)).toEqual(["1"]);
    expect(filtrarDetalhesBaixas(linhas, { ...filtros, busca: "bombons" }).map((l) => l.id)).toEqual(["1", "2"]);
  });

  it("combina os três filtros", () => {
    expect(filtrarDetalhesBaixas(linhas, { motivo: "Cortesia", almoxarifado: "Alm_SP_Fabrica", busca: "caixa" }).map((l) => l.id)).toEqual(["1"]);
  });
});
