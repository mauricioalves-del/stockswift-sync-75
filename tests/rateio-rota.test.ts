import { describe, expect, test } from "bun:test";
import { dividirCentavos, ratearRota } from "../src/lib/rateio-rota";

const fab = { lat: -23.592, lng: -46.6794 };
describe("rateio do custo da rota por entrega", () => {
  test("centavos exatos: a soma bate com o total", () => {
    const v = dividirCentavos(100, [1, 1, 1]);
    expect(v.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
    expect(v.sort()).toEqual([33.33, 33.33, 33.34]);
  });
  test("pela distância: mais longe paga mais; pedidos no mesmo endereço dividem a parada; soma = custo da rota", () => {
    const perto = { lat: -23.60, lng: -46.68 }; const longe = { lat: -22.90, lng: -47.06 }; // ~2 km e ~90 km da fábrica
    const itens = [{ id: "a", ...perto }, { id: "b", ...longe }, { id: "c", ...longe }];
    const comp = [{ chave: "combustivel", rotulo: "Combustível", valor: 300.01 }, { chave: "pedagio", rotulo: "Pedágio", valor: 40 }];
    const r = ratearRota(itens, fab, comp, "DISTANCIA");
    expect(r.map((x) => x.parada)).toEqual([1, 2, 2]);
    expect(r[1].pedidosNaParada).toBe(2);
    expect(Math.abs(r[1].total - r[2].total)).toBeLessThanOrEqual(0.02); // só o centavo do acerto
    expect(r[1].total).toBeGreaterThan(r[0].total * 10);
    expect(r.reduce((s, x) => s + x.total, 0)).toBeCloseTo(340.01, 2);
    expect(r.reduce((s, x) => s + x.partes.pedagio, 0)).toBeCloseTo(40, 2);
    expect(r.reduce((s, x) => s + x.peso, 0)).toBeCloseTo(1, 6);
  });
  test("igual por entrega", () => {
    const r = ratearRota([{ id: "a", lat: -23.6, lng: -46.68 }, { id: "b", lat: -22.9, lng: -47.06 }], fab, [{ chave: "t", rotulo: "T", valor: 50 }], "IGUAL");
    expect(r.map((x) => x.total)).toEqual([25, 25]);
  });
});
