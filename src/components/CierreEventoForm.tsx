import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { CALIFICACION_LABEL } from "../lib/resumen";
import type { CierreEvento } from "../types";
import { buttonPrimaryClass, buttonSecondaryClass, FormField, inputClass } from "./form/FormField";

const schema = z.object({
  calificacion: z.coerce.number().int().min(1, "Elige una calificación").max(5),
  resumen: z.string().trim().min(1, "Cuenta brevemente cómo estuvo el evento"),
  puntosMejora: z.string().trim(),
});

type CierreFormInput = z.input<typeof schema>;
export type CierreFormValues = z.output<typeof schema>;

interface CierreEventoFormProps {
  initialValues?: Pick<CierreEvento, "calificacion" | "resumen" | "puntosMejora">;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (values: CierreFormValues) => Promise<void>;
}

/** Evaluación del evento al cerrarlo: calificación general, cómo estuvo y puntos de mejora. */
export function CierreEventoForm({ initialValues, submitLabel, onCancel, onSubmit }: CierreEventoFormProps) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CierreFormInput, unknown, CierreFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initialValues ?? { calificacion: 0, resumen: "", puntosMejora: "" },
  });

  async function submit(values: CierreFormValues) {
    setError(null);
    try {
      await onSubmit(values);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el cierre");
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4">
      <FormField label="Calificación general" error={errors.calificacion?.message}>
        <select className={inputClass} {...register("calificacion")}>
          <option value={0}>Selecciona…</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} — {CALIFICACION_LABEL[n]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label="¿Cómo estuvo el evento?" error={errors.resumen?.message}>
        <textarea
          rows={4}
          className={inputClass}
          placeholder="Asistencia, ambiente, logística, lo que salió bien…"
          {...register("resumen")}
        />
      </FormField>
      <FormField label="Puntos de mejora" error={errors.puntosMejora?.message}>
        <textarea
          rows={4}
          className={inputClass}
          placeholder="Qué cambiar o reforzar para el próximo evento"
          {...register("puntosMejora")}
        />
      </FormField>
      {error && <p className="text-sm text-status-critical">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={buttonSecondaryClass}>
          Cancelar
        </button>
        <button type="submit" disabled={isSubmitting} className={buttonPrimaryClass}>
          {isSubmitting ? "Guardando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
