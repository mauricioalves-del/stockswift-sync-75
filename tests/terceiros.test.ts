import { describe, expect, test } from "bun:test";
import { PRECOS_PADRAO, cargaLitros, compararCorreios, consumoSugerido, custoRota, entregasPorViagem, lerMotorista, novoMotorista } from "../src/lib/terceiros";

describe("motoristas terceiros", () => {
  test("consumo sugerido cai com motor maior, etanol e utilitário", () => {
    const c10 = consumoSugerido("CARRO", "1.0", "GASOLINA"), c18 = consumoSugerido("CARRO", "1.8", "GASOLINA");
    expect(c10).toBeGreaterThan(c18);
    expect(consumoSugerido("CARRO", "1.0", "ETANOL")).toBeCloseTo(c10 * 0.7, 1);
    expect(consumoSugerido("UTILITARIO", "1.4", "GASOLINA")).toBeLessThan(consumoSugerido("CARRO", "1.4", "GASOLINA"));
    expect(consumoSugerido("MOTO", "moto 125-160", "GASOLINA")).toBeGreaterThan(20);
  });

  test("custo da rota = combustível + desgaste + motorista (com mínimo) + extras", () => {
    const m = { ...novoMotorista(), nome: "Teste", consumo_km_l: 10, custo_km_desgaste: 0.3, valor_hora: 40, diaria_minima: 150, extras_rota: 20, combustivel: "GASOLINA" as const };
    const c = custoRota({ km: 100, duracao_min: 300 }, m, PRECOS_PADRAO);
    expect(c.litros).toBe(10);
    expect(c.combustivel).toBeCloseTo(63.5, 2);
    expect(c.desgaste).toBe(30);
    expect(c.motorista).toBe(200); // 5 h × 40
    expect(c.total).toBeCloseTo(63.5 + 30 + 200 + 20, 2);
    // rota curta: vale o mínimo
    expect(custoRota({ km: 20, duracao_min: 90 }, m, PRECOS_PADRAO).motorista).toBe(150);
  });

  test("entregas por viagem: o que acabar primeiro (peso ou volume)", () => {
    const litros = cargaLitros(10, 20, 50, 1); // 10 L
    expect(litros).toBe(10);
    expect(entregasPorViagem({ capacidade_kg: 250, capacidade_litros: 450 }, { kg: 2.2, litros })).toEqual({ n: 45, limitante: "volume" });
    expect(entregasPorViagem({ capacidade_kg: 20, capacidade_litros: 450 }, { kg: 2, litros })).toEqual({ n: 10, limitante: "peso" });
  });

  test("comparação com Correios projeta a média quando faltam cotações", () => {
    expect(compararCorreios(200, null, 0, 10).veredito).toBe("SEM_REFERENCIA");
    const a = compararCorreios(200, 250, 10, 10);
    expect(a.veredito).toBe("TERCEIRO"); expect(a.diferenca).toBe(50);
    const b = compararCorreios(200, 100, 5, 10); // média 20 × 10 = 200
    expect(b.correiosRota).toBe(200); expect(b.veredito).toBe("TERCEIRO");
    expect(compararCorreios(300, 250, 10, 10).veredito).toBe("CORREIOS");
  });

  test("lerMotorista aceita vírgula e cai nos típicos", () => {
    const m = lerMotorista({ nome: " Zé ", tipo_veiculo: "UTILITARIO", motor: "1.4", consumo_km_l: "9,5", placa: "abc1d23" });
    expect(m.nome).toBe("Zé"); expect(m.consumo_km_l).toBe(9.5); expect(m.placa).toBe("ABC1D23"); expect(m.capacidade_kg).toBe(600);
  });
});

import { pracasNaRota, valorPedagios, pracasDoOverpass } from "../src/lib/pedagios";
import { estadoSP } from "../src/lib/cotacao-lote";
describe("pedágios e estado de SP", () => {
  // traçado reto leste-oeste em -23.51, passando pela praça A (no caminho) e longe da B (pista do outro sentido, ~80 m)
  const rota: [number, number][] = [[-46.70, -23.51], [-46.80, -23.51], [-46.90, -23.51]];
  const tab = [
    { osm_id: "node/1", nome: "A", operador: "X", lat: -23.51005, lng: -46.75, valor_carro: 4.2, valor_moto: 0 },
    { osm_id: "node/2", nome: "A", operador: "X", lat: -23.51010, lng: -46.7502, valor_carro: 4.2, valor_moto: 0 }, // outra cabine da mesma praça
    { osm_id: "node/3", nome: "B", operador: "Y", lat: -23.5108, lng: -46.85, valor_carro: 9, valor_moto: 0 },
  ];
  test("conta a praça do traçado uma vez e ignora a pista do outro sentido", () => {
    const l = pracasNaRota(rota, tab);
    expect(l.map((p) => p.nome)).toEqual(["A"]);
    expect(valorPedagios(l, tab, "CARRO").total).toBe(4.2);
    expect(valorPedagios(l, tab, "VAN").total).toBe(8.4);
    expect(valorPedagios(l, tab.map((p) => ({ ...p, ativo: false })), "CARRO").total).toBe(0);
  });
  test("custo da rota soma o pedágio", () => {
    const m = { ...novoMotorista(), nome: "T", consumo_km_l: 10, custo_km_desgaste: 0, valor_hora: 0, diaria_minima: 0, extras_rota: 0 };
    expect(custoRota({ km: 10, duracao_min: 60, pedagio: 4.2 }, m, PRECOS_PADRAO).total).toBeCloseTo(6.35 + 4.2, 2);
  });
  test("ida e volta: cada passagem paga a cabine do seu sentido (mão única paga só uma vez)", () => {
    // pista leste-oeste: quem vai para oeste (rumo 270) usa a pista norte; a cabine fica de frente para quem chega (90°)
    const idaVolta: [number, number][] = [[-46.70, -23.51], [-46.80, -23.51], [-46.90, -23.51], [-46.80, -23.51], [-46.70, -23.51]];
    const dupla = [
      { osm_id: "node/10", nome: "P - 1", operador: "Z", lat: -23.5098, lng: -46.75, valor_carro: 5, valor_moto: 0, sentido: "90" },   // cobra quem vai para oeste
      { osm_id: "node/11", nome: "P - 2", operador: "Z", lat: -23.5102, lng: -46.7501, valor_carro: 5, valor_moto: 0, sentido: "270" }, // cobra quem vai para leste
    ];
    const l = pracasNaRota(idaVolta, dupla);
    expect(l.map((p) => p.osm_id)).toEqual(["node/10", "node/11"]);
    expect(valorPedagios(l, dupla).total).toBe(10);
    // praça de mão única (só a cabine do sentido oeste): cobra na ida, não na volta
    expect(pracasNaRota(idaVolta, [dupla[0]]).map((p) => p.osm_id)).toEqual(["node/10"]);
    // cabine única que cobra os dois sentidos ("90;270"): cobra nas duas passagens
    expect(pracasNaRota(idaVolta, [{ ...dupla[0], sentido: "90;270" }]).length).toBe(2);
    // cabines escalonadas da mesma praça (mesmo nome, 2 km de distância, mesmo sentido): uma cobrança por passagem
    const escalonada = [dupla[0], { ...dupla[0], osm_id: "node/12", nome: "P - 3", lng: -46.77 }];
    expect(pracasNaRota(idaVolta, escalonada).length).toBe(1);
  });
  test("lê valor do Overpass", () => {
    const p = pracasDoOverpass([{ type: "node", id: 5, lat: -23.5, lon: -46.8, tags: { operator: "CCR AutoBAn", charge: "14.50BRL/motorcar;0.00BRL/motorcycle" } }]);
    expect(p[0]).toMatchObject({ osm_id: "node/5", operador: "AutoBAn", valor_carro: 14.5, valor_moto: 0 });
    const q = pracasDoOverpass([{ type: "node", id: 6, lat: -22.4, lon: -47.5, tags: { operator: "Eixo SP", note: "Rio Claro - 1", direction: "312", charge: "11.60BRL/motorcar" } },
      { type: "node", id: 7, lat: -22.7, lon: -46.3, tags: { note: "Pedagio informal por dentro de propriedade particular" } }]);
    expect(q).toEqual([expect.objectContaining({ osm_id: "node/6", nome: "Rio Claro - 1", sentido: "312", valor_carro: 11.6 })]);
    const ff = pracasDoOverpass([{ type: "node", id: 8, lat: -23.52, lon: -46.58, tags: { note: "Tatuapé", charge: "Mo-Fr 1.05BRL/motorcar;Sa-Su 1.76BRL/motorcar;Mo-Fr 0.00BRL/motorcycle" } }]);
    expect(ff[0]).toMatchObject({ valor_carro: 1.76, valor_moto: 0 });
  });
  test("estado de SP: Grande SP e interior sim, fora do estado não", () => {
    expect(estadoSP({ uf: "SP", cep: "04058-010" })).toBe(true);
    expect(estadoSP({ uf: "SP", cep: "13010-000" })).toBe(true);
    expect(estadoSP({ uf: "", cep: "14010-000" })).toBe(true);
    expect(estadoSP({ uf: "RJ", cep: "20040-000" })).toBe(false);
  });
});
