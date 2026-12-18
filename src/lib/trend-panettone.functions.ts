import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const schema = z.object({ nova_trend: z.boolean().optional() }).optional();

/**
 * Publica agora a atualização de Shelf dos Panettones no Slack (mesmo envio do agendamento diário).
 * Apenas gestores. Se a Trend de hoje já existe, publica a atualização nela; sem Trend hoje, abre a do dia.
 */
export const publicarTrendPanettoneAgora = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => schema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: gestor } = await context.supabase.rpc("is_gestor", { _user_id: context.userId });
    if (!gestor) return { ok: false, error: "Apenas gestores podem publicar a Trend." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cfg } = await (supabaseAdmin as any)
      .from("app_config").select("valor").eq("chave", "trend_panettone_cron_secret").maybeSingle();
    const secret = cfg?.valor ? String(cfg.valor).replace(/^"|"$/g, "") : "";
    if (!secret) return { ok: false, error: "Segredo do agendamento não configurado." };

    const r = await fetch(`${process.env["SUPABASE_URL"]}/functions/v1/trend-panettone-diario`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": secret, apikey: process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "" },
      body: JSON.stringify({ forcar: true, nova_trend: data?.nova_trend === true }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body?.ok === false) return { ok: false, error: body?.error ?? `Falha na publicação (HTTP ${r.status})` };
    return { ok: true, trend: body.trend as number | null, link: (body.link as string | null) ?? null };
  });
