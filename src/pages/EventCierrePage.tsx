import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CierreEventoForm } from "../components/CierreEventoForm";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { StatCard } from "../components/dashboard/StatCard";
import { buttonSecondaryClass } from "../components/form/FormField";
import { Modal } from "../components/Modal";
import { Navbar } from "../components/Navbar";
import { useEventData } from "../hooks/useEventData";
import { useEventPayments } from "../hooks/useEventPayments";
import { useEvents } from "../hooks/useEvents";
import { useExpenses } from "../hooks/useExpenses";
import { useOtherIncomes } from "../hooks/useOtherIncomes";
import { formatCOP, formatFecha } from "../lib/format";
import { CALIFICACION_LABEL, calcularResumenEvento } from "../lib/resumen";
import { actualizarCierreEvento, reabrirEvento } from "../services/events";
import type { MetodoPago } from "../types";

const metodoLabel: Record<MetodoPago, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};

/** Reporte general de un evento finalizado: cifras consolidadas, evaluación y descarga en Excel. */
export function EventCierrePage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { events, loading: loadingEvents } = useEvents();
  const { localities, palcosByLocality, salesByLocality, loading } = useEventData(eventId);
  const { payments } = useEventPayments(eventId);
  const { gastos } = useExpenses(eventId);
  const { otrosIngresos } = useOtherIncomes(eventId);
  const [editando, setEditando] = useState(false);
  const [confirmandoReabrir, setConfirmandoReabrir] = useState(false);
  const [reabriendo, setReabriendo] = useState(false);
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!eventId) return null;
  const evento = events.find((e) => e.id === eventId);
  const cierre = evento?.cierre;

  const resumen = calcularResumenEvento({
    localities,
    palcosByLocality,
    salesByLocality,
    payments,
    gastos,
    otrosIngresos,
  });

  async function handleDescargar() {
    if (!evento) return;
    setDescargando(true);
    setError(null);
    try {
      const { descargarReporteCierre } = await import("../lib/report");
      await descargarReporteCierre({
        eventoNombre: evento.nombre,
        eventoFecha: formatFecha(evento.fecha),
        eventoLugar: evento.lugar,
        cierre,
        resumen,
        localities,
        palcosByLocality,
        salesByLocality,
        gastos,
        otrosIngresos,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el reporte");
    } finally {
      setDescargando(false);
    }
  }

  async function handleReabrir() {
    setReabriendo(true);
    setError(null);
    try {
      await reabrirEvento(eventId!);
      setConfirmandoReabrir(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo reabrir el evento");
    } finally {
      setReabriendo(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-2">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-text-primary">Reporte de cierre</h1>
            {evento && (
              <p className="text-sm text-text-secondary">
                {[evento.lugar, formatFecha(evento.fecha)].filter(Boolean).join(" · ")}
                {cierre && evento.estado === "finalizado" && (
                  <> · Finalizado el {new Date(cierre.finalizadoAt).toLocaleDateString("es-CO")}</>
                )}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDescargar}
              disabled={descargando || loading || !evento}
              className={`inline-flex min-h-11 items-center ${buttonSecondaryClass}`}
            >
              {descargando ? "Generando..." : "Descargar reporte de cierre (Excel)"}
            </button>
            {evento?.estado === "finalizado" && (
              <button
                type="button"
                onClick={() => setConfirmandoReabrir(true)}
                className={`inline-flex min-h-11 items-center ${buttonSecondaryClass}`}
              >
                Reabrir evento
              </button>
            )}
          </div>
        </div>

        {error && (
          <p className="mb-4 rounded-md bg-status-critical/10 px-3 py-2 text-sm text-status-critical">{error}</p>
        )}

        {!loadingEvents && evento?.estado !== "finalizado" && (
          <div className="mb-6 rounded-xl border border-dashed border-gridline p-4 text-sm text-text-secondary">
            Este evento sigue activo. Las cifras son las de este momento; para registrar la evaluación,
            finalízalo desde el{" "}
            <Link to={`/eventos/${eventId}`} className="font-medium text-series-1 underline">
              Dashboard
            </Link>
            .
          </div>
        )}

        {loading && <p className="mb-4 text-text-muted">Cargando datos del evento...</p>}

        {/* Balance final: la cifra principal del cierre. */}
        <section className="mb-8 rounded-xl border border-gridline bg-surface-1 p-5 shadow-sm">
          <p className="text-sm text-text-secondary">Balance final (ingresos − gastos)</p>
          <p
            className={`mt-1 font-display text-4xl font-bold tabular-nums ${
              resumen.balance < 0 ? "text-status-critical" : "text-status-good"
            }`}
          >
            {formatCOP(resumen.balance)}
          </p>
          <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-4">
            <Cifra label="Recaudado por palcos y boletas" value={formatCOP(resumen.recaudadoVentas)} />
            <Cifra label="Otros ingresos" value={formatCOP(resumen.otrosIngresos)} />
            <Cifra label="Ingresos totales" value={formatCOP(resumen.ingresosTotales)} />
            <Cifra label="Gastos" value={formatCOP(resumen.gastos)} />
          </dl>
          {resumen.pendientePorCobrar > 0 && (
            <p className="mt-4 rounded-md bg-status-warning/10 px-3 py-2 text-sm text-text-primary">
              Quedan <strong>{formatCOP(resumen.pendientePorCobrar)}</strong> pendientes por cobrar de reservas
              que no se pagaron completas; no están incluidos en el balance.
            </p>
          )}
        </section>

        <section className="mb-8 rounded-xl border border-gridline bg-surface-1 p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-text-primary">Evaluación del evento</h2>
            {evento?.estado === "finalizado" && (
              <button
                type="button"
                onClick={() => setEditando(true)}
                className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-series-1 hover:bg-surface-2"
              >
                {cierre ? "Editar evaluación" : "Agregar evaluación"}
              </button>
            )}
          </div>
          {cierre ? (
            <div className="space-y-4">
              <p className="text-text-primary">
                <span className="font-display text-2xl font-bold">{cierre.calificacion}/5</span>{" "}
                <span className="text-text-secondary">· {CALIFICACION_LABEL[cierre.calificacion]}</span>
              </p>
              <div>
                <h3 className="mb-1 text-sm font-semibold text-text-secondary">¿Cómo estuvo el evento?</h3>
                <p className="whitespace-pre-line text-text-primary">{cierre.resumen}</p>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-semibold text-text-secondary">Puntos de mejora</h3>
                <p className="whitespace-pre-line text-text-primary">
                  {cierre.puntosMejora || <span className="text-text-muted">Sin puntos de mejora registrados.</span>}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-text-muted">Aún no se ha registrado la evaluación de este evento.</p>
          )}
        </section>

        <h2 className="mb-3 text-lg font-semibold text-text-primary">Palcos y boletas</h2>
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <StatCard label="Ocupación de palcos" value={`${resumen.ocupacionPalcos}%`} />
          <StatCard label="Palcos vendidos" value={String(resumen.palcos.vendidos)} accentClass="text-status-good" />
          <StatCard label="Palcos separados" value={String(resumen.palcos.separados)} accentClass="text-status-warning" />
          <StatCard label="Palcos de cortesía" value={String(resumen.palcos.cortesias)} accentClass="text-series-1" />
          <StatCard label="Palcos sin vender" value={String(resumen.palcos.disponibles)} />
          <StatCard label="Boletas vendidas" value={String(resumen.boletas.vendidas)} accentClass="text-status-good" />
          <StatCard label="Boletas separadas" value={String(resumen.boletas.separadas)} accentClass="text-status-warning" />
        </div>

        <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className="overflow-x-auto rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Por localidad</h2>
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="border-b border-gridline text-left text-text-secondary">
                  <th className="py-2 pr-3 font-medium">Localidad</th>
                  <th className="py-2 pr-3 text-right font-medium">Palcos ocupados</th>
                  <th className="py-2 pr-3 text-right font-medium">Recaudado</th>
                  <th className="py-2 text-right font-medium">Pendiente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gridline">
                {resumen.porLocalidad.map((loc) => (
                  <tr key={loc.nombre}>
                    <td className="py-2 pr-3 text-text-primary">{loc.nombre}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-text-primary">
                      {loc.palcosOcupados} / {loc.palcosTotal}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-text-primary">{formatCOP(loc.recaudado)}</td>
                    <td className="py-2 text-right tabular-nums text-text-primary">{formatCOP(loc.pendiente)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Recaudo por método de pago</h2>
            <dl className="space-y-2 text-sm">
              {(Object.keys(metodoLabel) as MetodoPago[]).map((m) => (
                <div key={m} className="flex justify-between gap-3">
                  <dt className="text-text-secondary">{metodoLabel[m]}</dt>
                  <dd className="tabular-nums text-text-primary">{formatCOP(resumen.recaudadoPorMetodo[m])}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </main>

      {editando && evento && (
        <Modal title="Evaluación del evento" onClose={() => setEditando(false)} widthClass="max-w-2xl">
          <CierreEventoForm
            initialValues={cierre}
            submitLabel="Guardar evaluación"
            onCancel={() => setEditando(false)}
            onSubmit={async (values) => {
              await actualizarCierreEvento(evento.id, values, !cierre);
              setEditando(false);
            }}
          />
        </Modal>
      )}

      {confirmandoReabrir && (
        <ConfirmDialog
          title="Reabrir evento"
          message="El evento volverá a quedar activo. La evaluación de cierre se conserva y podrás finalizarlo de nuevo cuando quieras."
          confirmLabel={reabriendo ? "Reabriendo..." : "Reabrir"}
          confirmDisabled={reabriendo}
          onCancel={() => setConfirmandoReabrir(false)}
          onConfirm={handleReabrir}
        />
      )}
    </div>
  );
}

function Cifra({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-text-secondary">{label}</dt>
      <dd className="font-display text-lg font-bold tabular-nums text-text-primary">{value}</dd>
    </div>
  );
}
