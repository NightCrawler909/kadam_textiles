import { inDemo } from "../services/demo";
import { useEffect } from "react";
import { supabase } from "../utils/supabase";
export function useRealtime(tables: string[], refresh: () => void) {
  useEffect(() => {
    if (inDemo()) {
      window.addEventListener("demo-update", refresh);
      return () => window.removeEventListener("demo-update", refresh);
    }
    let channel = supabase.channel("kadam-" + crypto.randomUUID());
    for (const table of tables)
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        refresh,
      );
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tables.join(","), refresh]);
}
