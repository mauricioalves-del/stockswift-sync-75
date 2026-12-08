-- Transactional regression: all test rows are rolled back, including trigger side effects.
DO $$
DECLARE
  _pedido public.abast_pedido_itens;
  _req public.requisicao_itens;
  _caso record;
  _id uuid;
  _codigo text;
BEGIN
  SELECT * INTO STRICT _pedido FROM public.abast_pedido_itens
    WHERE id_produto = '05104039' LIMIT 1;
  SELECT * INTO STRICT _req FROM public.requisicao_itens
    WHERE requisicao_id = 'eb7eac02-c290-45b0-8c77-cbe96ed3cee5'
    AND id_produto = '05104039';
  BEGIN
    FOR _caso IN SELECT * FROM (VALUES
      ('5104039', '05104039'),
      ('5104033', '05104033'),
      ('5104020', '05104020'),
      ('5104120', '05104120'),
      ('5104119', '05104119'),
      ('5004176', '05004176'),
      (' 5104039.0 ', '05104039'),
      ('190213105', '0190213105')
    ) AS casos(entrada, esperado) LOOP
      _id := gen_random_uuid();
      INSERT INTO public.abast_pedido_itens
        SELECT (jsonb_populate_record(NULL::public.abast_pedido_itens,
          to_jsonb(_pedido) || jsonb_build_object('id', _id, 'id_produto', _caso.entrada,
            'qtd_pedida', 1, 'qtd_separada', 0, 'aceito', false))).*
        RETURNING id_produto INTO _codigo;
      IF _codigo IS DISTINCT FROM _caso.esperado THEN
        RAISE EXCEPTION 'Pedido: entrada %, esperado %, recebido %', _caso.entrada, _caso.esperado, _codigo;
      END IF;
      UPDATE public.abast_pedido_itens SET id_produto = _caso.entrada
        WHERE id = _id RETURNING id_produto INTO _codigo;
      IF _codigo IS DISTINCT FROM _caso.esperado THEN
        RAISE EXCEPTION 'Edição de pedido: código incorreto %', _codigo;
      END IF;
      _id := gen_random_uuid();
      INSERT INTO public.requisicao_itens
        SELECT (jsonb_populate_record(NULL::public.requisicao_itens,
          to_jsonb(_req) || jsonb_build_object('id', _id, 'id_produto', _caso.entrada,
            'quantidade_solicitada', 1, 'quantidade_aprovada', 0,
            'quantidade_atendida', 0, 'quantidade_separada', 0,
            'lotes_separados', '[]'::jsonb, 'separado_em', NULL, 'separado_por', NULL))).*
        RETURNING id_produto INTO _codigo;
      IF _codigo IS DISTINCT FROM _caso.esperado THEN
        RAISE EXCEPTION 'Requisição: entrada %, esperado %, recebido %', _caso.entrada, _caso.esperado, _codigo;
      END IF;
      UPDATE public.requisicao_itens SET id_produto = _caso.entrada
        WHERE id = _id RETURNING id_produto INTO _codigo;
      IF _codigo IS DISTINCT FROM _caso.esperado THEN
        RAISE EXCEPTION 'Edição de requisição: código incorreto %', _codigo;
      END IF;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'Z0001', MESSAGE = 'Testes concluídos; desfazer somente os registros de teste';
  EXCEPTION WHEN SQLSTATE 'Z0001' THEN
    RAISE NOTICE '32 verificações passaram; nenhum registro de teste persistido';
  END;
END;
$$;