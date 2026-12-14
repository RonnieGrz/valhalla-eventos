import type { BoletaSale, Gasto, Localidad, MetodoPago, OtroIngreso, Palco, Payment } from "../types";
import {
  contarBoletasPorEstado,
  contarPalcosPorEstado,
  montoComprometidoPalco,
  montoRecaudadoPalco,
} from "./estado";

export interface ResumenLocalidad {
  nombre: string;
  palcosTotal: number;
  palcosOcupados: number;
  boletasVendidasOSeparadas: number;
  comprometido: number;
  recaudado: number;
  pendiente: number;
}

export interface ResumenEvento {
  palcos: ReturnType<typeof contarPalcosPorEstado>;
  boletas: ReturnType<typeof contarBoletasPorEstado>;
  /** Palcos con comprador o de cortesía sobre el total (0–100). */
  ocupacionPalcos: number;
  /** Lo que deberían pagar todas las reservas y ventas (sin cortesías). */
  comprometidoVentas: number;
  /** Lo efectivamente abonado por palcos y boletas. */
  recaudadoVentas: number;
  pendientePorCobrar: number;
  otrosIngresos: number;
  /** Recaudado por ventas + otros ingresos. */
  ingresosTotales: number;
  gastos: number;
  /** Ingresos totales − gastos. */
  balance: number;
  recaudadoPorMetodo: Record<MetodoPago, number>;
  porLocalidad: ResumenLocalidad[];
}

export interface ResumenEventoParams {
  localities: Localidad[];
  palcosByLocality: Record<string, Palco[]>;
  salesByLocality: Record<string, BoletaSale[]>;
  payments: Payment[];
  gastos: Gasto[];
  otrosIngresos: OtroIngreso[];
}

/** Cifras consolidadas del evento: ventas, cartera, otros ingresos, gastos y balance. */
export function calcularResumenEvento({
  localities,
  palcosByLocality,
  salesByLocality,
  payments,
  gastos,
  otrosIngresos,
}: ResumenEventoParams): ResumenEvento {
  const allPalcos = localities.flatMap((l) => palcosByLocality[l.id] ?? []);
  const allSales = localities.flatMap((l) => salesByLocality[l.id] ?? []);
  const palcos = contarPalcosPorEstado(allPalcos);

  const porLocalidad = localities.map((loc) => {
    const ps = palcosByLocality[loc.id] ?? [];
    const sales = salesByLocality[loc.id] ?? [];
    const comprometido =
      ps.reduce((s, p) => s + montoComprometidoPalco(p), 0) +
      sales.reduce((s, sale) => s + sale.montoTotal, 0);
    const recaudado =
      ps.reduce((s, p) => s + montoRecaudadoPalco(p), 0) +
      sales.reduce((s, sale) => s + sale.montoAbonado, 0);
    return {
      nombre: loc.nombre,
      palcosTotal: ps.length,
      palcosOcupados: ps.filter((p) => p.estado !== "disponible").length,
      boletasVendidasOSeparadas: sales.reduce((s, sale) => s + sale.cantidad, 0),
      comprometido,
      recaudado,
      pendiente: Math.max(0, comprometido - recaudado),
    };
  });

  const comprometidoVentas = porLocalidad.reduce((s, l) => s + l.comprometido, 0);
  const recaudadoVentas = porLocalidad.reduce((s, l) => s + l.recaudado, 0);
  const totalOtrosIngresos = otrosIngresos.reduce((s, i) => s + i.monto, 0);
  const totalGastos = gastos.reduce((s, g) => s + g.monto, 0);
  const ingresosTotales = recaudadoVentas + totalOtrosIngresos;

  const recaudadoPorMetodo = payments.reduce<Record<MetodoPago, number>>(
    (acc, p) => {
      acc[p.metodo] = (acc[p.metodo] ?? 0) + p.monto;
      return acc;
    },
    { efectivo: 0, transferencia: 0, tarjeta: 0 },
  );

  return {
    palcos,
    boletas: contarBoletasPorEstado(allSales),
    ocupacionPalcos:
      palcos.total > 0 ? Math.round(((palcos.total - palcos.disponibles) / palcos.total) * 100) : 0,
    comprometidoVentas,
    recaudadoVentas,
    pendientePorCobrar: porLocalidad.reduce((s, l) => s + l.pendiente, 0),
    otrosIngresos: totalOtrosIngresos,
    ingresosTotales,
    gastos: totalGastos,
    balance: ingresosTotales - totalGastos,
    recaudadoPorMetodo,
    porLocalidad,
  };
}

export const CALIFICACION_LABEL: Record<number, string> = {
  1: "Muy malo",
  2: "Malo",
  3: "Regular",
  4: "Bueno",
  5: "Excelente",
};
