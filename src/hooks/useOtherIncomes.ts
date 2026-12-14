import { useEffect, useState } from "react";
import { listenMovimientos } from "../services/movimientos";
import type { OtroIngreso } from "../types";

export function useOtherIncomes(eventId: string | undefined) {
  const [otrosIngresos, setOtrosIngresos] = useState<OtroIngreso[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!eventId) return;
    setLoading(true);
    return listenMovimientos(eventId, "otherIncomes", (data) => {
      setOtrosIngresos(data);
      setLoading(false);
    });
  }, [eventId]);

  return { otrosIngresos, loading };
}
