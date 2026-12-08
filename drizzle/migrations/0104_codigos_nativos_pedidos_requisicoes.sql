CREATE INDEX IF NOT EXISTS estoque_sistemico_codigo_nativo_idx ON public.estoque_sistemico ((ltrim(btrim(id_produto), '0')));

CREATE OR REPLACE FUNCTION public.pedido_codigo_nativo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _codigo text;
  _variantes integer;
  _entrada text := btrim(NEW.id_produto);
BEGIN
  IF _entrada ~ '^[0-9]+\.0+$' THEN
    _entrada := regexp_replace(_entrada, '\.0+$', '');
  END IF;
  SELECT min(e.id_produto), count(DISTINCT e.id_produto)
    INTO _codigo, _variantes
    FROM public.estoque_sistemico e
    WHERE ltrim(btrim(e.id_produto), '0') = ltrim(_entrada, '0');
  IF _variantes > 1 THEN
    RAISE EXCEPTION 'Código % possui referências nativas conflitantes no estoque. Regularize o cadastro antes de usar no pedido.', NEW.id_produto;
  END IF;
  NEW.id_produto := COALESCE(_codigo, _entrada);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.pedido_codigo_nativo() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pedido_codigo_nativo() TO service_role;

CREATE TRIGGER pedido_item_codigo_nativo
BEFORE INSERT OR UPDATE OF id_produto ON public.abast_pedido_itens
FOR EACH ROW EXECUTE FUNCTION public.pedido_codigo_nativo();

CREATE TRIGGER requisicao_item_codigo_nativo
BEFORE INSERT OR UPDATE OF id_produto ON public.requisicao_itens
FOR EACH ROW EXECUTE FUNCTION public.pedido_codigo_nativo();