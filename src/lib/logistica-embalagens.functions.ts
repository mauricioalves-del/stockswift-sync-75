import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { embalagemSchema } from "./logistica-embalagens";

export const salvarEmbalagem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => embalagemSchema.parse(data))
  .handler(async ({ data, context }) => {
    const { id, ...campos } = data;
    const sb = context.supabase;
    const gravacao = id ? sb.from("log_embalagens").update(campos).eq("id", id) : sb.from("log_embalagens").insert(campos);
    const { data: registro, error } = await gravacao.select("id").single();
    if (error) throw new Error(error.code === "23505" ? "Já existe uma embalagem com esse nome." : "Não foi possível salvar a embalagem. Verifique sua permissão e tente novamente.");
    return registro;
  });
