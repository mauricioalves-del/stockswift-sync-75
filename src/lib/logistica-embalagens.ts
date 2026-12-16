import { z } from "zod";

const decimal = (v: unknown) => typeof v === "string" ? (v.trim() ? Number(v.trim().replace(",", ".")) : NaN) : v;
export const embalagemSchema = z.object({
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(1, "Informe o nome da embalagem.").max(120, "O nome deve ter até 120 caracteres."),
  tipo: z.enum(["isopor", "gelox", "caixa", "outro"]),
  capacidade_kg: z.preprocess((v) => v === "" || v == null ? null : decimal(v), z.number().finite().positive("A capacidade deve ser maior que zero.").nullable()),
  custo: z.preprocess(decimal, z.number().finite().nonnegative("O custo não pode ser negativo.")),
  ativo: z.boolean(),
});
export type Embalagem = z.infer<typeof embalagemSchema>;
