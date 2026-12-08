import { describe, expect, it } from "bun:test";
import { lerQuantidade, montarCatalogoPerfis, portfolioVigente } from "../src/lib/ativacao";

const pf = (sku: string, classe: string, vigencia: string, reg = "2026-01-01T00:00:00Z") => ({ sku, descricao: `Prod ${sku}`, classe, vigencia, registrado_em: reg });

describe("portfolioVigente", () => {
  it("usa a última vigência até a data e respeita REMOVIDO", () => {
    const m = portfolioVigente([pf("0501", "LINHA", "2026-11-01"), pf("0501", "MTO", "2027-01-01"), pf("0502", "LINHA", "2026-10-01"), pf("0502", "REMOVIDO", "2026-11-15")], "2026-12-08");
    expect(m.get("501")?.classe).toBe("LINHA");
    expect(m.has("502")).toBe(false);
  });
});

describe("montarCatalogoPerfis", () => {
  it("portfólio + incluídos + itens de perfil − removidos, com quantidades por perfil", () => {
    const portfolio = portfolioVigente([pf("0501", "LINHA", "2026-11-01"), pf("0502", "INOVACAO", "2026-11-01")], "2026-12-08");
    const { linhas, removidos } = montarCatalogoPerfis({
      portfolio,
      ajustes: [
        { chave: "502", id_produto: "0502", descricao: null, unidade: null, acao: "REMOVIDO", por_nome: "A", em: "2026-12-08T10:00:00Z" },
        { chave: "900", id_produto: "0900", descricao: "Brinde", unidade: "UN", acao: "INCLUIDO", por_nome: "A", em: "2026-12-08T10:00:00Z" },
      ],
      itens: [
        { perfil: "P", id_produto: "0501", descricao: null, unidade: "PC", quantidade: 10 },
        { perfil: "G", id_produto: "501", descricao: null, unidade: null, quantidade: 30 },
        { perfil: "M", id_produto: "0777", descricao: "Avulso", unidade: null, quantidade: 5 },
        { perfil: "M", id_produto: "0502", descricao: null, unidade: null, quantidade: 4 },
      ],
    });
    const por = Object.fromEntries(linhas.map((l) => [l.sku, l]));
    expect(Object.keys(por).sort()).toEqual(["0501", "0777", "0900"]);
    expect(por["0501"].qtd).toEqual({ P: 10, M: null, G: 30 });
    expect(por["0501"].unidade).toBe("PC");
    expect(por["0900"].origem).toBe("INCLUIDO");
    expect(por["0777"].origem).toBe("PERFIL");
    expect(removidos.map((r) => r.id_produto)).toEqual(["0502"]);
  });
});

describe("lerQuantidade", () => {
  it("vazio, decimal com vírgula, milhar e inválido", () => {
    expect(lerQuantidade(" ")).toBeNull();
    expect(lerQuantidade("2,5")).toBe(2.5);
    expect(lerQuantidade("1.000")).toBe(1000);
    expect(lerQuantidade("abc")).toBeNaN();
    expect(lerQuantidade("-1")).toBeNaN();
  });
});
