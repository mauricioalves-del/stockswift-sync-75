import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Papéis no pilar Ativação (validados de novo em cada função do banco). */
export function useAtivPapeis() {
  return useQuery({
    queryKey: ["ativ-papeis"], staleTime: 300000,
    queryFn: async () => ((await (supabase as any).rpc("ativ_meus_papeis")).data ?? { gestor: false, comercial: false, operar: false, cadastrar: false }) as { gestor: boolean; comercial: boolean; operar: boolean; cadastrar: boolean },
  });
}
