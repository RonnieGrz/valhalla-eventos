import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { StatCard } from "../components/dashboard/StatCard";
import { inputClass } from "../components/form/FormField";
import { GastoForm } from "../components/GastoForm";
import { Modal } from "../components/Modal";
import { Navbar } from "../components/Navbar";
import { useExpenses } from "../hooks/useExpenses";
import { useOtherIncomes } from "../hooks/useOtherIncomes";
import { formatCOP, formatFecha } from "../lib/format";
import {
  createMovimiento,
  deleteMovimiento,
  updateMovimiento,
  type ColeccionMovimientos,
  type Movimiento,
} from "../services/movimientos";

type TipoMovimiento = "gasto" | "ingreso";

const CONFIG: Record<
  TipoMovimiento,
  {
    coleccion: ColeccionMovimientos;
    titulo: string;
    singular: string;
    totalLabel: string;
    registradosLabel: string;
    registrarTitulo: string;
    agregarLabel: string;
    vacio: string;
    cargando: string;
    totalAccent: string;
  }
> = {
  gasto: {
    coleccion: "expenses",
    titulo: "Gastos",
    singular: "gasto",
    totalLabel: "Total gastado",
    registradosLabel: "Gastos registrados",
    registrarTitulo: "Registrar gasto",
    agregarLabel: "Agregar gasto",
    vacio: "Aún no hay gastos. Registra el primero con el formulario de arriba.",
    cargando: "Cargando gastos...",
    totalAccent: "text-status-critical",
  },
  ingreso: {
    coleccion: "otherIncomes",
    titulo: "Otros ingresos",
    singular: "ingreso",
    totalLabel: "Total otros ingresos",
    registradosLabel: "Ingresos registrados",
    registrarTitulo: "Registrar ingreso",
    agregarLabel: "Agregar ingreso",
    vacio:
      "Aún no hay otros ingresos. Registra aquí lo que entra por fuera de palcos y boletas (patrocinios, bar, parqueadero, etc.).",
    cargando: "Cargando ingresos...",
    totalAccent: "text-status-good",
  },
};

/** Gastos u otros ingresos del evento: registro rápido, historial con búsqueda, edición y borrado. */
export function EventMovimientosPage({ tipo }: { tipo: TipoMovimiento }) {
  const { eventId } = useParams<{ eventId: string }>();
  const config = CONFIG[tipo];
  // Ambos listeners son baratos; se usa el que corresponde al tipo de la página.
  const gastosData = useExpenses(tipo === "gasto" ? eventId : undefined);
  const ingresosData = useOtherIncomes(tipo === "ingreso" ? eventId : undefined);
  const gastos: Movimiento[] = tipo === "gasto" ? gastosData.gastos : ingresosData.otrosIngresos;
  const loading = tipo === "gasto" ? gastosData.loading : ingresosData.loading;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Movimiento | null>(null);
  const [toDelete, setToDelete] = useState<Movimiento | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = useMemo(() => gastos.reduce((sum, g) => sum + g.monto, 0), [gastos]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? gastos.filter((g) => g.descripcion.toLowerCase().includes(q)) : gastos;
  }, [gastos, query]);
  const totalFiltrado = useMemo(() => filtered.reduce((sum, g) => sum + g.monto, 0), [filtered]);

  if (!eventId) return null;

  async function confirmDelete() {
    if (!eventId || !toDelete) return;
    setBusy(true);
    setError(null);
    try {
      await deleteMovimiento(eventId, config.coleccion, toDelete.id);
      setToDelete(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : `No se pudo eliminar el ${config.singular}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-2">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="mb-6 font-display text-2xl font-bold text-text-primary">{config.titulo}</h1>

        <div className="mb-6 grid grid-cols-2 gap-3 sm:max-w-md">
          <StatCard label={config.totalLabel} value={formatCOP(total)} accentClass={config.totalAccent} />
          <StatCard label={config.registradosLabel} value={String(gastos.length)} />
        </div>

        <section className="mb-8 rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm sm:p-5">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">{config.registrarTitulo}</h2>
          <GastoForm
            key={tipo}
            tipo={tipo}
            submitLabel={config.agregarLabel}
            onSubmit={(values) => createMovimiento(eventId, config.coleccion, values)}
          />
        </section>

        {error && (
          <p className="mb-4 rounded-md bg-status-critical/10 px-3 py-2 text-sm text-status-critical">
            {error}
          </p>
        )}

        {loading && <p className="text-text-muted">{config.cargando}</p>}

        {!loading && gastos.length === 0 && (
          <div className="rounded-xl border border-dashed border-gridline p-10 text-center text-text-muted">
            {config.vacio}
          </div>
        )}

        {!loading && gastos.length > 0 && (
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Historial</h2>
              {query.trim() && (
                <span className="text-sm text-text-secondary">
                  {filtered.length} resultado{filtered.length === 1 ? "" : "s"} · {formatCOP(totalFiltrado)}
                </span>
              )}
            </div>
            {gastos.length > 5 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por descripción"
                className={`${inputClass} mb-3`}
                aria-label={`Buscar ${config.singular} por descripción`}
              />
            )}
            {filtered.length === 0 ? (
              <p className="text-sm text-text-muted">
                Ningún {config.singular} coincide con "{query}".
              </p>
            ) : (
              <ul className="divide-y divide-gridline overflow-hidden rounded-xl border border-gridline bg-surface-1">
                {filtered.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                    <span className="w-24 shrink-0 text-sm text-text-secondary">{formatFecha(g.fecha)}</span>
                    <span className="min-w-0 flex-1 basis-40 break-words text-text-primary">
                      {g.descripcion}
                    </span>
                    <span className="font-display font-bold tabular-nums text-text-primary">
                      {formatCOP(g.monto)}
                    </span>
                    <span className="flex gap-1">
                      <button
                        onClick={() => setEditing(g)}
                        className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-series-1 hover:bg-surface-2"
                        aria-label={`Editar ${config.singular} ${g.descripcion}`}
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => setToDelete(g)}
                        className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-status-critical hover:bg-status-critical/10"
                        aria-label={`Eliminar ${config.singular} ${g.descripcion}`}
                      >
                        Eliminar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>

      {editing && (
        <Modal title={`Editar ${config.singular}`} onClose={() => setEditing(null)} widthClass="max-w-2xl">
          <GastoForm
            tipo={tipo}
            initialValues={{ fecha: editing.fecha, descripcion: editing.descripcion, monto: editing.monto }}
            submitLabel="Guardar cambios"
            onCancel={() => setEditing(null)}
            onSubmit={async (values) => {
              await updateMovimiento(eventId, config.coleccion, editing.id, values);
              setEditing(null);
            }}
          />
        </Modal>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Eliminar ${config.singular}`}
          message={`¿Eliminar "${toDelete.descripcion}" por ${formatCOP(toDelete.monto)}? Esta acción no se puede deshacer.`}
          confirmLabel={busy ? "Eliminando..." : "Eliminar"}
          confirmDisabled={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}
