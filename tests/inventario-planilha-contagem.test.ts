import { describe, expect, it } from "bun:test";
import { CAB_CONTAGEM, CAB_FORA, lerPlanilhaContagem, lerQuantidade, linhasContagemCega, linhasForaDaLista } from "../src/lib/inventario-planilha-contagem";

const itens = [
  { id: "a", codigo_produto: "05004058", descricao: "Barra", lote: "L1", grupo: "PA", unidade: "PC" },
  { id: "b", codigo_produto: "05004058", descricao: "Barra", lote: "L2", grupo: "PA", unidade: "PC" },
  { id: "c", codigo_produto: "361", descricao: "Bombona 50L", lote: "00001002025", grupo: null, unidade: "PC" },
];

describe("planilha de contagem às cegas", () => {
  it("não leva saldo do sistema nem quantidade já contada", () => {
    const l = linhasContagemCega(itens, () => "Fam");
    expect(l[0]).toEqual(CAB_CONTAGEM);
    expect(CAB_CONTAGEM.join(" ").toLowerCase()).not.toContain("sistema");
    expect(l[1]).toEqual(["05004058", "Barra", "PC", "PA", "Fam", "L1", null, null, null]);
    expect(l).toHaveLength(4);
  });
  it("segunda aba vem vazia para itens fora da lista", () => {
    const f = linhasForaDaLista(3);
    expect(f[0]).toEqual(CAB_FORA); expect(f).toHaveLength(4); expect(f[1]!.every((c) => c == null)).toBe(true);
  });
  it("lê quantidade brasileira e recusa texto", () => {
    expect(lerQuantidade("1.234,5")).toBe(1234.5); expect(lerQuantidade(7)).toBe(7); expect(lerQuantidade("")).toBeNull(); expect(lerQuantidade("dez")).toBeNaN();
  });
});

describe("importação da contagem", () => {
  const cab = CAB_CONTAGEM;
  it("lança só linhas preenchidas e casa SKU sem zero à esquerda", () => {
    const r = lerPlanilhaContagem([{ nome: "Contagem", linhas: [cab, [5004058, "Barra", "PC", "", "", "L1", 10, "B2", "ok"], ["05004058", "Barra", "PC", "", "", "L2", "", "", ""], ["361", "Bombona", "PC", "", "", 1002025, "3,5", "", ""]] }], itens);
    expect(r.lancamentos).toEqual([{ id: "a", sku: "05004058", descricao: "Barra", lote: "L1", qtd: 10, local: "B2", obs: "ok" }, { id: "c", sku: "361", descricao: "Bombona 50L", lote: "00001002025", qtd: 3.5, local: "", obs: "" }]);
    expect(r.emBranco).toBe(1); expect(r.fora).toEqual([]); expect(r.avisos).toEqual([]);
  });
  it("zero contado é lançamento, não em branco", () => {
    const r = lerPlanilhaContagem([{ nome: "Contagem", linhas: [cab, ["05004058", "", "", "", "", "L1", 0, "", ""]] }], itens);
    expect(r.lancamentos[0]!.qtd).toBe(0);
  });
  it("item da segunda aba e lote novo viram fora da lista", () => {
    const r = lerPlanilhaContagem([{ nome: "Contagem", linhas: [cab, ["05004058", "Barra", "", "", "", "L9", 4, "", ""]] }, { nome: "Fora da lista", linhas: [CAB_FORA, ["0999", "Novo", "PC", "X1", 2, "A1", "achado"]] }], itens);
    expect(r.lancamentos).toEqual([]);
    expect(r.fora).toEqual([{ sku: "05004058", descricao: "Barra", lote: "L9", qtd: 4, local: "", obs: "" }, { sku: "0999", descricao: "Novo", lote: "X1", qtd: 2, local: "A1", obs: "achado" }]);
  });
  it("avisa quantidade inválida, soma repetidos e exige colunas", () => {
    const r = lerPlanilhaContagem([{ nome: "Contagem", linhas: [cab, ["05004058", "", "", "", "", "L1", "abc", "", ""], ["05004058", "", "", "", "", "L2", 1, "", ""], ["05004058", "", "", "", "", "L2", 2, "", ""]] }, { nome: "Outra", linhas: [["Nome", "Valor"], ["x", 1]] }], itens);
    expect(r.lancamentos).toEqual([{ id: "b", sku: "05004058", descricao: "Barra", lote: "L2", qtd: 3, local: "", obs: "" }]);
    expect(r.avisos).toHaveLength(3);
  });
});
