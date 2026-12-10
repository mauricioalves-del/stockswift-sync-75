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
