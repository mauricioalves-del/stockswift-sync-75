ALTER POLICY trend_panettone_select ON public.trend_panettone TO authenticated USING (
  (SELECT public.equipe_aprovada_para_leitura((SELECT auth.uid())))
  AND (SELECT public.usuario_aprovado((SELECT auth.uid())))
  AND ((SELECT public.is_gestor((SELECT auth.uid()))) OR (SELECT public.has_role((SELECT auth.uid()), 'COORDENADOR_CONTROLE'::public.app_role)))
);
ALTER POLICY trend_panettone_envios_select ON public.trend_panettone_envios TO authenticated USING (
  (SELECT public.equipe_aprovada_para_leitura((SELECT auth.uid())))
  AND (SELECT public.usuario_aprovado((SELECT auth.uid())))
  AND ((SELECT public.is_gestor((SELECT auth.uid()))) OR (SELECT public.has_role((SELECT auth.uid()), 'COORDENADOR_CONTROLE'::public.app_role)))
);