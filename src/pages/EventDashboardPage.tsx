import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CierreEventoForm } from "../components/CierreEventoForm";
import { Modal } from "../components/Modal";
import { Navbar } from "../components/Navbar";
import { PalcoEstadoChart } from "../components/dashboard/PalcoEstadoChart";
import { RecaudoTimelineChart } from "../components/dashboard/RecaudoTimelineChart";
import { StatCard } from "../components/dashboard/StatCard";
import {
  VentasPorLocalidadChart,
  type VentasPorLocalidadDatum,
} from "../components/dashboard/VentasPorLocalidadChart";
import { buttonPrimaryClass, buttonSecondaryClass, inputClass } from "../components/form/FormField";
import { useEventData } from "../hooks/useEventData";
import { useEventPayments } from "../hooks/useEventPayments";
import { useExpenses } from "../hooks/useExpenses";
import { useOtherIncomes } from "../hooks/useOtherIncomes";
import { useEvents } from "../hooks/useEvents";
import {
  contarBoletasPorEstado,
  contarPalcosPorEstado,
  montoComprometidoPalco,
  montoRecaudadoPalco,
} from "../lib/estado";
import { formatCOP, formatFecha } from "../lib/format";
import { paymentMatchesQuery } from "../lib/search";
import { finalizarEvento } from "../services/events";
import { getPalcoBoletaSales } from "../services/palcos";
import type { BoletaSale, Comprador, MetodoPago, Palco, Payment } from "../types";

const metodoLabel: Record<MetodoPago, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};

interface PaymentContext {
  palcoNumero?: number;
  comprador: Comprador | null;
  descripcion: string;
}

/**
 * Un pago no guarda a quién/qué palco pertenece (solo eventId/localidadId para
 * las queries del dashboard); esto lo reconstruye cruzando el id del padre
 * (capturado en listenEventPayments) contra los palcos y ventas ya cargados.
 */
function resolvePaymentContext(
  payment: Payment,
  palcoById: Map<string, Palco>,
  saleById: Map<string, BoletaSale>,
): PaymentContext {
  if (payment.palcoId) {
    const palco = palcoById.get(payment.palcoId);
    if (payment.parentId === payment.palcoId) {
      return {
        palcoNumero: palco?.numero,
        comprador: palco?.comprador ?? null,
        descripcion: `Palco N.° ${palco?.numero ?? "?"}`,
      };
    }
    return {
      palcoNumero: palco?.numero,
      comprador: null,
      descripcion: `Palco N.° ${palco?.numero ?? "?"} (boleta suelta)`,
    };
  }
  const sale = payment.parentId ? saleById.get(payment.parentId) : undefined;
  return {
    comprador: sale?.comprador ?? null,
    descripcion: sale ? `Boleta suelta — ${sale.comprador.nombre}` : "Boleta suelta",
  };
}

export function EventDashboardPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { localities, palcosByLocality, salesByLocality, allPalcos, allSales, loading } =
    useEventData(eventId);
  const { payments } = useEventPayments(eventId);
  const { gastos } = useExpenses(eventId);
  const { otrosIngresos } = useOtherIncomes(eventId);
  const navigate = useNavigate();
  const [finalizando, setFinalizando] = useState(false);
  const { events } = useEvents();
  const [descargando, setDescargando] = useState(false);
  const [descargandoEntrega, setDescargandoEntrega] = useState(false);
  const [metodoFiltro, setMetodoFiltro] = useState<MetodoPago | "todos">("todos");
  const [busquedaPagos, setBusquedaPagos] = useState("");

  if (!eventId) return null;

  const evento = events.find((e) => e.id === eventId);

  async function handleDescargarReporte() {
    setDescargando(true);
    try {
      // Import dinámico: exceljs es pesado y solo se necesita al descargar el reporte,
      // no en cada visita al Dashboard.
      const { descargarReporteEvento } = await import("../lib/report");
      await descargarReporteEvento({
        eventoNombre: evento?.nombre ?? "evento",
        localities,
        palcosByLocality,
        salesByLocality,
      });
    } finally {
      setDescargando(false);
    }
  }

  async function handleDescargarPlanillaEntrega() {
    setDescargandoEntrega(true);
    try {
      const { descargarPlanillaEntrega } = await import("../lib/report");
      // Las boletas sueltas vendidas dentro de palcos no se escuchan en el dashboard:
      // se leen una vez, solo de los palcos que tienen asientos vendidos.
      const palcosConBoletas = localities.flatMap((l) =>
        (palcosByLocality[l.id] ?? [])
          .filter((p) => p.vendiblePorBoleta && p.boletasVendidas > 0)
          .map((p) => ({ localityId: l.id, palcoId: p.id })),
      );
      const ventasPorPalco = await Promise.all(
        palcosConBoletas.map(({ localityId, palcoId }) =>
          getPalcoBoletaSales(eventId!, localityId, palcoId),
        ),
      );
      const palcoSalesByPalco = Object.fromEntries(
        palcosConBoletas.map(({ palcoId }, i) => [palcoId, ventasPorPalco[i]]),
      );
      await descargarPlanillaEntrega({
        eventoNombre: evento?.nombre ?? "evento",
        localities,
        palcosByLocality,
        salesByLocality,
        palcoSalesByPalco,
      });
    } finally {
      setDescargandoEntrega(false);
    }
  }

  const palcoStats = contarPalcosPorEstado(allPalcos);
  const boletaStats = contarBoletasPorEstado(allSales);

  const montoComprometido =
    allPalcos.reduce((sum, p) => sum + montoComprometidoPalco(p), 0) +
    allSales.reduce((sum, s) => sum + s.montoTotal, 0);
  const montoRecaudado =
    allPalcos.reduce((sum, p) => sum + montoRecaudadoPalco(p), 0) +
    allSales.reduce((sum, s) => sum + s.montoAbonado, 0);
  const montoPendiente = Math.max(0, montoComprometido - montoRecaudado);
  const totalGastos = gastos.reduce((sum, g) => sum + g.monto, 0);
  const totalOtrosIngresos = otrosIngresos.reduce((sum, i) => sum + i.monto, 0);
  const balance = montoRecaudado + totalOtrosIngresos - totalGastos;

  const recaudadoPorMetodo = payments.reduce<Record<MetodoPago, number>>(
    (acc, p) => {
      acc[p.metodo] = (acc[p.metodo] ?? 0) + p.monto;
      return acc;
    },
    { efectivo: 0, transferencia: 0, tarjeta: 0 },
  );

  const palcoById = new Map(allPalcos.map((p) => [p.id, p]));
  const saleById = new Map(allSales.map((s) => [s.id, s]));

  const pagosFiltrados = payments
    .filter((p) => metodoFiltro === "todos" || p.metodo === metodoFiltro)
    .map((p) => ({ payment: p, contexto: resolvePaymentContext(p, palcoById, saleById) }))
    .filter(({ contexto }) => paymentMatchesQuery(contexto, busquedaPagos))
    .reverse();

  const ventasPorLocalidad: VentasPorLocalidadDatum[] = localities.map((loc) => {
    const palcos = palcosByLocality[loc.id] ?? [];
    const sales = salesByLocality[loc.id] ?? [];
    const comprometido =
      palcos.reduce((s, p) => s + montoComprometidoPalco(p), 0) +
      sales.reduce((s, sale) => s + sale.montoTotal, 0);
    const recaudado =
      palcos.reduce((s, p) => s + montoRecaudadoPalco(p), 0) + sales.reduce((s, sale) => s + sale.montoAbonado, 0);
    return {
      nombre: loc.nombre,
      recaudado,
      pendiente: Math.max(0, comprometido - recaudado),
    };
  });

  return (
    <div className="min-h-screen bg-surface-2">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold text-text-primary">Dashboard</h1>
          <div className="flex flex-wrap gap-2">
            {evento?.estado === "activo" && (
              <button
                type="button"
                onClick={() => setFinalizando(true)}
                className={`inline-flex min-h-11 items-center ${buttonPrimaryClass}`}
              >
                Finalizar evento
              </button>
            )}
            <button
              type="button"
              onClick={handleDescargarPlanillaEntrega}
              disabled={descargandoEntrega || loading}
              className={`inline-flex min-h-11 items-center gap-2 ${buttonSecondaryClass}`}
            >
              <DownloadIcon className="h-4 w-4" />
              {descargandoEntrega ? "Generando..." : "Planilla de entrega (Excel)"}
            </button>
            <button
              type="button"
              onClick={handleDescargarReporte}
              disabled={descargando || loading}
              className={`inline-flex min-h-11 items-center gap-2 ${buttonSecondaryClass}`}
            >
              <DownloadIcon className="h-4 w-4" />
              {descargando ? "Generando..." : "Descargar reporte (Excel)"}
            </button>
          </div>
        </div>

        {evento?.estado === "finalizado" && (
          <Link
            to={`/eventos/${eventId}/cierre`}
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-series-1/40 bg-series-1/5 px-4 py-3 text-sm transition hover:bg-series-1/10"
          >
            <span className="text-text-primary">
              Este evento está finalizado
              {evento.cierre && ` desde el ${new Date(evento.cierre.finalizadoAt).toLocaleDateString("es-CO")}`}.
            </span>
            <span className="font-medium text-series-1">
              Ver reporte de cierre <span aria-hidden="true">→</span>
            </span>
          </Link>
        )}

        <Link
          to={`/eventos/${eventId}/localidades`}
          className="group mb-8 flex flex-col items-start gap-3 rounded-xl border border-gridline bg-surface-1 p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="font-display text-lg font-semibold text-text-primary">Palcos y boletas</p>
            <p className="text-sm text-text-secondary">
              Entra a las localidades para ver reservas, vender boletas y registrar abonos.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-series-1 px-4 py-2 text-sm font-medium text-on-accent transition group-hover:opacity-90">
            Ver localidades
            <span aria-hidden="true">→</span>
          </span>
        </Link>

        {loading && <p className="text-text-muted">Cargando datos del evento...</p>}

        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <StatCard label="Palcos disponibles" value={String(palcoStats.disponibles)} />
          <StatCard label="Palcos separados" value={String(palcoStats.separados)} accentClass="text-status-warning" />
          <StatCard label="Palcos vendidos" value={String(palcoStats.vendidos)} accentClass="text-status-good" />
          <StatCard label="Palcos de cortesía" value={String(palcoStats.cortesias)} accentClass="text-series-1" />
          <StatCard label="Boletas separadas" value={String(boletaStats.separadas)} accentClass="text-status-warning" />
          <StatCard label="Boletas vendidas" value={String(boletaStats.vendidas)} accentClass="text-status-good" />
          <StatCard label="Total palcos" value={String(palcoStats.total)} />
        </div>

        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard label="Ingresos comprometidos" value={formatCOP(montoComprometido)} />
          <StatCard label="Recaudado" value={formatCOP(montoRecaudado)} accentClass="text-status-good" />
          <StatCard label="Pendiente por cobrar" value={formatCOP(montoPendiente)} accentClass="text-status-warning" />
        </div>

        <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Recaudado" value={formatCOP(montoRecaudado)} accentClass="text-status-good" />
          <Link to={`/eventos/${eventId}/ingresos`} className="block" aria-label="Ver otros ingresos del evento">
            <StatCard label="Otros ingresos" value={formatCOP(totalOtrosIngresos)} accentClass="text-status-good" />
          </Link>
          <Link to={`/eventos/${eventId}/gastos`} className="block" aria-label="Ver gastos del evento">
            <StatCard label="Gastos" value={formatCOP(totalGastos)} accentClass="text-status-critical" />
          </Link>
          <StatCard
            label="Balance (ingresos − gastos)"
            value={formatCOP(balance)}
            accentClass={balance < 0 ? "text-status-critical" : "text-status-good"}
          />
        </div>

        <div className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">Recaudado por método de pago</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(Object.keys(metodoLabel) as MetodoPago[]).map((metodo) => (
              <button
                key={metodo}
                type="button"
                onClick={() => setMetodoFiltro((prev) => (prev === metodo ? "todos" : metodo))}
                className={`rounded-xl text-left transition duration-150 ease-out-strong ${
                  metodoFiltro === metodo ? "ring-2 ring-series-1" : ""
                }`}
              >
                <StatCard label={metodoLabel[metodo]} value={formatCOP(recaudadoPorMetodo[metodo])} />
              </button>
            ))}
          </div>
        </div>

        <div className="mb-8 rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">Verificar pagos</h2>
          <div className="mb-3 flex flex-col gap-3 sm:flex-row">
            <select
              value={metodoFiltro}
              onChange={(e) => setMetodoFiltro(e.target.value as MetodoPago | "todos")}
              className={`sm:max-w-xs ${inputClass}`}
              aria-label="Filtrar pagos por método de pago"
            >
              <option value="todos">Todos los métodos</option>
              {(Object.keys(metodoLabel) as MetodoPago[]).map((metodo) => (
                <option key={metodo} value={metodo}>
                  {metodoLabel[metodo]}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={busquedaPagos}
              onChange={(e) => setBusquedaPagos(e.target.value)}
              placeholder="Buscar por número de palco o nombre del comprador"
              className={inputClass}
              aria-label="Buscar pagos por número de palco o comprador"
            />
          </div>
          {pagosFiltrados.length === 0 ? (
            <p className="text-sm text-text-muted">Ningún pago coincide con el filtro.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-gridline overflow-y-auto">
              {pagosFiltrados.map(({ payment, contexto }) => (
                <li key={payment.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-text-primary">{formatCOP(payment.monto)}</p>
                    <p className="text-text-muted">
                      {formatFecha(payment.fecha)} · {metodoLabel[payment.metodo]} · {contexto.descripcion}
                      {payment.nota ? ` · ${payment.nota}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Estado de los palcos</h2>
            <PalcoEstadoChart
              disponibles={palcoStats.disponibles}
              separados={palcoStats.separados}
              vendidos={palcoStats.vendidos}
              cortesias={palcoStats.cortesias}
            />
          </div>
          <div className="rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-text-primary">Recaudo por localidad</h2>
            <VentasPorLocalidadChart data={ventasPorLocalidad} />
          </div>
        </div>

        <div className="rounded-xl border border-gridline bg-surface-1 p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-text-primary">Recaudo acumulado en el tiempo</h2>
          <RecaudoTimelineChart payments={payments} />
        </div>
      </main>

      {finalizando && evento && (
        <Modal title="Finalizar evento" onClose={() => setFinalizando(false)} widthClass="max-w-2xl">
          <p className="mb-4 text-sm text-text-secondary">
            Registra cómo estuvo el evento para el reporte de cierre. El evento quedará marcado como
            finalizado; si hace falta, podrás reabrirlo desde el reporte.
          </p>
          <CierreEventoForm
            initialValues={evento.cierre}
            submitLabel="Finalizar evento"
            onCancel={() => setFinalizando(false)}
            onSubmit={async (values) => {
              await finalizarEvento(evento.id, values);
              setFinalizando(false);
              navigate(`/eventos/${evento.id}/cierre`);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 2v8" />
      <path d="M4.5 7.5L8 11l3.5-3.5" />
      <path d="M2.5 12.5v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1" />
    </svg>
  );
}
