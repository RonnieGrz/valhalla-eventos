import ExcelJS from "exceljs";
import type {
  BoletaSale,
  CierreEvento,
  Comprador,
  EstadoVenta,
  Gasto,
  Localidad,
  MetodoPago,
  OtroIngreso,
  Palco,
  PalcoBoletaSale,
} from "../types";
import { CALIFICACION_LABEL, type ResumenEvento } from "./resumen";
import { montoComprometidoPalco, montoRecaudadoPalco, saldoPendiente } from "./estado";

const ESTADO_LABEL: Record<EstadoVenta, string> = {
  disponible: "Disponible",
  separado: "Separado",
  vendido: "Vendido",
};

const CURRENCY_FORMAT = '"$"#,##0';
const HEADER_FILL = "FF49111C";
const HEADER_FONT_COLOR = "FFFFFFFF";

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: HEADER_FONT_COLOR } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: "middle" };
  });
  row.height = 20;
}

function applyCurrencyFormat(row: ExcelJS.Row, keys: string[]) {
  for (const key of keys) {
    row.getCell(key).numFmt = CURRENCY_FORMAT;
  }
}

interface ReporteEventoParams {
  eventoNombre: string;
  localities: Localidad[];
  palcosByLocality: Record<string, Palco[]>;
  salesByLocality: Record<string, BoletaSale[]>;
}

/** Construye el workbook del reporte (palcos + boletas sueltas). Puro y testeable fuera del navegador. */
export function buildReporteEventoWorkbook(params: ReporteEventoParams): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Valhalla Eventos";
  workbook.created = new Date();
  agregarHojasVentas(workbook, params);
  workbook.title = `Reporte ${params.eventoNombre}`;
  return workbook;
}

/** Agrega las hojas "Palcos" y "Boletas sueltas" (detalle de ventas) a un workbook. */
function agregarHojasVentas(
  workbook: ExcelJS.Workbook,
  { localities, palcosByLocality, salesByLocality }: ReporteEventoParams,
) {
  const localidadNombre = (id: string) => localities.find((l) => l.id === id)?.nombre ?? "";

  // --- Palcos: uno por fila, con su estado, comprador, deuda y disponibilidad. ---
  const palcosSheet = workbook.addWorksheet("Palcos");
  palcosSheet.columns = [
    { header: "Localidad", key: "localidad", width: 20 },
    { header: "Palco #", key: "numero", width: 10 },
    { header: "Estado", key: "estado", width: 14 },
    { header: "Comprador", key: "comprador", width: 24 },
    { header: "Cédula", key: "cedula", width: 16 },
    { header: "Teléfono", key: "telefono", width: 16 },
    { header: "Precio palco", key: "precio", width: 14 },
    { header: "Comprometido", key: "comprometido", width: 14 },
    { header: "Abonado", key: "abonado", width: 14 },
    { header: "Deuda", key: "deuda", width: 14 },
    { header: "Vendible por boleta", key: "vendiblePorBoleta", width: 16 },
    { header: "Asientos vendidos", key: "boletasVendidas", width: 14 },
    { header: "Capacidad", key: "capacidad", width: 12 },
    { header: "Sillas adicionales vendidas", key: "sillasAdicionalesVendidas", width: 20 },
    { header: "Precio silla adicional", key: "precioSillaAdicional", width: 18 },
    { header: "Sillas adicionales cortesía", key: "sillasAdicionalesCortesia", width: 20 },
  ];
  styleHeaderRow(palcosSheet.getRow(1));

  const allPalcos = localities
    .flatMap((l) => palcosByLocality[l.id] ?? [])
    .sort((a, b) => {
      const nombreA = localidadNombre(a.localidadId);
      const nombreB = localidadNombre(b.localidadId);
      return nombreA === nombreB ? a.numero - b.numero : nombreA.localeCompare(nombreB);
    });

  for (const palco of allPalcos) {
    const comprometido = montoComprometidoPalco(palco);
    const abonado = montoRecaudadoPalco(palco);
    const deuda = saldoPendiente(comprometido, abonado);
    const row = palcosSheet.addRow({
      localidad: localidadNombre(palco.localidadId),
      numero: palco.numero,
      estado: palco.cortesia ? "Cortesía" : ESTADO_LABEL[palco.estado],
      comprador: palco.comprador?.nombre ?? "",
      cedula: palco.comprador?.cedula ?? "",
      telefono: palco.comprador?.telefono ?? "",
      precio: palco.precio,
      comprometido,
      abonado,
      deuda,
      vendiblePorBoleta: palco.vendiblePorBoleta ? "Sí" : "No",
      boletasVendidas: palco.vendiblePorBoleta ? palco.boletasVendidas : "",
      capacidad: palco.capacidad,
      sillasAdicionalesVendidas: palco.sillasAdicionalesVendidas > 0 ? palco.sillasAdicionalesVendidas : "",
      precioSillaAdicional: palco.sillasAdicionalesVendidas > 0 ? palco.precioSillaAdicional : "",
      sillasAdicionalesCortesia: palco.sillasAdicionalesCortesia > 0 ? palco.sillasAdicionalesCortesia : "",
    });
    applyCurrencyFormat(row, ["precio", "comprometido", "abonado", "deuda", "precioSillaAdicional"]);
  }
  palcosSheet.autoFilter = "A1:P1";
  palcosSheet.views = [{ state: "frozen", ySplit: 1 }];

  // --- Boletas sueltas: una fila por venta (comprador + cantidad de asientos). ---
  const boletasSheet = workbook.addWorksheet("Boletas sueltas");
  boletasSheet.columns = [
    { header: "Localidad", key: "localidad", width: 20 },
    { header: "Comprador", key: "comprador", width: 24 },
    { header: "Cédula", key: "cedula", width: 16 },
    { header: "Teléfono", key: "telefono", width: 16 },
    { header: "Cantidad", key: "cantidad", width: 10 },
    { header: "Precio unitario", key: "precioUnitario", width: 14 },
    { header: "Monto total", key: "montoTotal", width: 14 },
    { header: "Abonado", key: "abonado", width: 14 },
    { header: "Deuda", key: "deuda", width: 14 },
    { header: "Estado", key: "estado", width: 14 },
  ];
  styleHeaderRow(boletasSheet.getRow(1));

  const allSales = localities
    .flatMap((l) => salesByLocality[l.id] ?? [])
    .sort((a, b) => localidadNombre(a.localidadId).localeCompare(localidadNombre(b.localidadId)));

  for (const sale of allSales) {
    const deuda = saldoPendiente(sale.montoTotal, sale.montoAbonado);
    const row = boletasSheet.addRow({
      localidad: localidadNombre(sale.localidadId),
      comprador: sale.comprador.nombre,
      cedula: sale.comprador.cedula,
      telefono: sale.comprador.telefono,
      cantidad: sale.cantidad,
      precioUnitario: sale.precioUnitario,
      montoTotal: sale.montoTotal,
      abonado: sale.montoAbonado,
      deuda,
      estado: ESTADO_LABEL[sale.estado],
    });
    applyCurrencyFormat(row, ["precioUnitario", "montoTotal", "abonado", "deuda"]);
  }
  boletasSheet.autoFilter = "A1:J1";
  boletasSheet.views = [{ state: "frozen", ySplit: 1 }];
}

const COMBINING_DIACRITICS = new RegExp("[̀-ͯ]", "g");

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(COMBINING_DIACRITICS, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-+|-+$)/g, "");
}

function descargarWorkbook(buffer: ArrayBuffer, fileName: string) {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function fechaHoy(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Genera el reporte y dispara su descarga como .xlsx en el navegador. */
export async function descargarReporteEvento(params: ReporteEventoParams): Promise<void> {
  const workbook = buildReporteEventoWorkbook(params);
  const buffer = await workbook.xlsx.writeBuffer();
  descargarWorkbook(buffer as ArrayBuffer, `reporte-${slugify(params.eventoNombre)}-${fechaHoy()}.xlsx`);
}

// --- Planilla de entrega de palcos ---

interface PlanillaEntregaParams {
  eventoNombre: string;
  localities: Localidad[];
  palcosByLocality: Record<string, Palco[]>;
  salesByLocality: Record<string, BoletaSale[]>;
  /** Ventas de boletas sueltas dentro de palcos vendibles por boleta, por id de palco. */
  palcoSalesByPalco: Record<string, PalcoBoletaSale[]>;
}

const ENTREGA_HEADER_FILL = "FFCFC4C1";
const ENTREGA_SHADE_FILL = "FFF3EEEB";
const ENTREGA_BORDER_COLOR = "FF5A3E3A";
const ENTREGA_DASH_COLOR = "FF8C8C8C";
const ENTREGA_FONT = "Cambria";

interface FilaEntrega {
  palco: number | string;
  comprador: Comprador;
  boletas: number;
  saldo: number;
}

/**
 * Filas de entrega de una localidad: palcos reservados completos y, dentro de cada palco
 * vendible por boleta, sus ventas de boletas sueltas (ordenado por número de palco); al
 * final, las boletas sueltas de la localidad que no pertenecen a ningún palco.
 */
function filasEntregaLocalidad(
  palcos: Palco[],
  sales: BoletaSale[],
  palcoSalesByPalco: Record<string, PalcoBoletaSale[]>,
): FilaEntrega[] {
  const filas: FilaEntrega[] = [];
  const porNombre = (a: { comprador: Comprador }, b: { comprador: Comprador }) =>
    a.comprador.nombre.localeCompare(b.comprador.nombre);

  for (const palco of [...palcos].sort((a, b) => a.numero - b.numero)) {
    if (palco.comprador && !palco.cortesia && palco.estado !== "disponible") {
      filas.push({
        palco: palco.numero,
        comprador: palco.comprador,
        boletas: palco.capacidad + palco.sillasAdicionalesVendidas + palco.sillasAdicionalesCortesia,
        saldo: saldoPendiente(montoComprometidoPalco(palco), montoRecaudadoPalco(palco)),
      });
    }
    for (const sale of [...(palcoSalesByPalco[palco.id] ?? [])].sort(porNombre)) {
      filas.push({
        palco: palco.numero,
        comprador: sale.comprador,
        boletas: sale.cantidad,
        saldo: saldoPendiente(sale.montoTotal, sale.montoAbonado),
      });
    }
  }

  for (const sale of [...sales].sort(porNombre)) {
    filas.push({
      palco: "—",
      comprador: sale.comprador,
      boletas: sale.cantidad,
      saldo: saldoPendiente(sale.montoTotal, sale.montoAbonado),
    });
  }
  return filas;
}

/**
 * Planilla imprimible para entregar palcos y boletas sueltas: una hoja por localidad con
 * los palcos separados y pagados (sin cortesías) y las ventas de boletas sueltas, su saldo
 * pendiente y espacio para la firma.
 */
export function buildPlanillaEntregaWorkbook({
  eventoNombre,
  localities,
  palcosByLocality,
  salesByLocality,
  palcoSalesByPalco,
}: PlanillaEntregaParams): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Valhalla Eventos";
  workbook.created = new Date();
  workbook.title = `Entrega de palcos ${eventoNombre}`;

  const columnas = [
    { header: "Palco", width: 8, shaded: false, align: "center" },
    { header: "Nombre", width: 26, shaded: true, align: "left" },
    { header: "Cédula", width: 14, shaded: false, align: "center" },
    { header: "Teléfono", width: 13, shaded: true, align: "center" },
    { header: "Boletas", width: 9, shaded: false, align: "center" },
    { header: "Saldo pendiente", width: 14, shaded: true, align: "center" },
    { header: "Cancelado", width: 11, shaded: false, align: "center" },
    { header: "Firma entrega", width: 26, shaded: true, align: "left" },
  ] as const;
  const lastCol = columnas.length;
  const border: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: ENTREGA_BORDER_COLOR } },
    bottom: { style: "thin", color: { argb: ENTREGA_BORDER_COLOR } },
    left: { style: "thin", color: { argb: ENTREGA_BORDER_COLOR } },
    right: { style: "thin", color: { argb: ENTREGA_BORDER_COLOR } },
  };
  const usedNames = new Set<string>();

  for (const localidad of localities) {
    const filas = filasEntregaLocalidad(
      palcosByLocality[localidad.id] ?? [],
      salesByLocality[localidad.id] ?? [],
      palcoSalesByPalco,
    );
    if (filas.length === 0) continue;

    const sheet = workbook.addWorksheet(nombreHoja(localidad.nombre, usedNames), {
      pageSetup: {
        paperSize: 9,
        orientation: "portrait",
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printTitlesRow: "4:4",
        margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 },
      },
    });
    sheet.columns = columnas.map((c) => ({ width: c.width }));

    // Título con línea punteada debajo, como en el formato de referencia.
    const titulo = localities.length > 1 ? `Palcos ${eventoNombre} — ${localidad.nombre}` : `Palcos ${eventoNombre}`;
    sheet.mergeCells(1, 1, 1, lastCol);
    const tituloCell = sheet.getCell(1, 1);
    tituloCell.value = titulo;
    tituloCell.font = { name: ENTREGA_FONT, size: 20 };
    tituloCell.alignment = { vertical: "middle" };
    sheet.getRow(1).height = 34;
    for (let c = 1; c <= lastCol; c++) {
      sheet.getCell(1, c).border = {
        bottom: { style: "dashed", color: { argb: ENTREGA_DASH_COLOR } },
      };
    }
    sheet.getRow(2).height = 8;
    sheet.getRow(3).height = 8;

    const header = sheet.getRow(4);
    columnas.forEach((col, i) => {
      const cell = header.getCell(i + 1);
      cell.value = col.header;
      cell.font = { name: ENTREGA_FONT, size: 10 };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTREGA_HEADER_FILL } };
      cell.border = border;
    });
    header.height = 36;

    filas.forEach((fila, idx) => {
      const row = sheet.getRow(5 + idx);
      row.values = [
        fila.palco,
        fila.comprador.nombre,
        fila.comprador.cedula,
        fila.comprador.telefono,
        fila.boletas,
        fila.saldo,
        fila.saldo === 0 ? "Sí" : "",
        "",
      ];
      row.height = 26;
      columnas.forEach((col, i) => {
        const cell = row.getCell(i + 1);
        cell.font = { name: ENTREGA_FONT, size: 11 };
        cell.border = border;
        cell.alignment = { vertical: "middle", horizontal: col.align, wrapText: i === 1 };
        if (col.shaded) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTREGA_SHADE_FILL } };
        }
      });
      row.getCell(6).numFmt = CURRENCY_FORMAT;
    });

    sheet.views = [{ state: "frozen", ySplit: 4, showGridLines: false }];
  }

  if (workbook.worksheets.length === 0) {
    const sheet = workbook.addWorksheet("Palcos");
    sheet.getCell(1, 1).value = `Palcos ${eventoNombre}`;
    sheet.getCell(1, 1).font = { name: ENTREGA_FONT, size: 20 };
    sheet.getCell(3, 1).value = "No hay palcos ni boletas sueltas separados o pagados para entregar.";
  }

  return workbook;
}

/** Nombre de hoja válido para Excel (máx. 31 caracteres, sin []:*?/\\) y único en el libro. */
function nombreHoja(nombre: string, usados: Set<string>): string {
  const base = (nombre.replace(/[[\]:*?/\\]/g, " ").trim() || "Localidad").slice(0, 31);
  let candidato = base;
  for (let n = 2; usados.has(candidato.toLowerCase()); n++) {
    const sufijo = ` (${n})`;
    candidato = base.slice(0, 31 - sufijo.length) + sufijo;
  }
  usados.add(candidato.toLowerCase());
  return candidato;
}

/** Genera la planilla de entrega de palcos y dispara su descarga como .xlsx. */
export async function descargarPlanillaEntrega(params: PlanillaEntregaParams): Promise<void> {
  const workbook = buildPlanillaEntregaWorkbook(params);
  const buffer = await workbook.xlsx.writeBuffer();
  descargarWorkbook(
    buffer as ArrayBuffer,
    `entrega-palcos-${slugify(params.eventoNombre)}-${fechaHoy()}.xlsx`,
  );
}

// --- Reporte de cierre ---

interface ReporteCierreParams extends ReporteEventoParams {
  eventoFecha: string;
  eventoLugar: string;
  cierre?: CierreEvento;
  resumen: ResumenEvento;
  gastos: Gasto[];
  otrosIngresos: OtroIngreso[];
}

const METODO_LABEL: Record<MetodoPago, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
};

/**
 * Reporte general de cierre: hoja "Resumen" (cifras consolidadas y evaluación del evento),
 * seguida del detalle de ventas, gastos y otros ingresos.
 */
export function buildReporteCierreWorkbook(params: ReporteCierreParams): ExcelJS.Workbook {
  const { eventoNombre, eventoFecha, eventoLugar, cierre, resumen } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Valhalla Eventos";
  workbook.created = new Date();
  workbook.title = `Cierre ${eventoNombre}`;

  const sheet = workbook.addWorksheet("Resumen");
  sheet.columns = [{ width: 34 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];

  const tituloCell = sheet.getCell("A1");
  tituloCell.value = `Reporte de cierre — ${eventoNombre}`;
  tituloCell.font = { bold: true, size: 16, color: { argb: HEADER_FILL } };
  sheet.getCell("A2").value = [eventoLugar, eventoFecha].filter(Boolean).join(" · ");
  sheet.getCell("A2").font = { color: { argb: "FF666666" } };
  if (cierre) {
    sheet.getCell("A3").value = `Finalizado el ${new Date(cierre.finalizadoAt).toLocaleDateString("es-CO")}`;
    sheet.getCell("A3").font = { color: { argb: "FF666666" } };
  }

  let r = 5;
  const seccion = (titulo: string) => {
    const cell = sheet.getCell(r, 1);
    cell.value = titulo;
    cell.font = { bold: true, color: { argb: HEADER_FONT_COLOR } };
    sheet.mergeCells(r, 1, r, 5);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    r++;
  };
  const fila = (label: string, value: number | string, moneda = true) => {
    sheet.getCell(r, 1).value = label;
    const cell = sheet.getCell(r, 2);
    cell.value = value;
    if (moneda && typeof value === "number") cell.numFmt = CURRENCY_FORMAT;
    cell.alignment = { horizontal: "right" };
    r++;
  };

  seccion("Finanzas");
  fila("Recaudado por palcos y boletas", resumen.recaudadoVentas);
  fila("Otros ingresos", resumen.otrosIngresos);
  fila("Ingresos totales", resumen.ingresosTotales);
  fila("Gastos", resumen.gastos);
  fila("Balance (ingresos − gastos)", resumen.balance);
  sheet.getCell(r - 1, 1).font = { bold: true };
  sheet.getCell(r - 1, 2).font = { bold: true, color: { argb: resumen.balance < 0 ? "FFC0392B" : "FF1E7B45" } };
  fila("Ventas comprometidas", resumen.comprometidoVentas);
  fila("Pendiente por cobrar", resumen.pendientePorCobrar);
  r++;

  seccion("Recaudo por método de pago");
  for (const metodo of Object.keys(METODO_LABEL) as MetodoPago[]) {
    fila(METODO_LABEL[metodo], resumen.recaudadoPorMetodo[metodo]);
  }
  r++;

  seccion("Palcos y boletas");
  fila("Palcos totales", resumen.palcos.total, false);
  fila("Palcos vendidos", resumen.palcos.vendidos, false);
  fila("Palcos separados", resumen.palcos.separados, false);
  fila("Palcos de cortesía", resumen.palcos.cortesias, false);
  fila("Palcos disponibles", resumen.palcos.disponibles, false);
  fila("Ocupación de palcos", `${resumen.ocupacionPalcos}%`, false);
  fila("Boletas sueltas vendidas", resumen.boletas.vendidas, false);
  fila("Boletas sueltas separadas", resumen.boletas.separadas, false);
  r++;

  seccion("Por localidad");
  const headers = ["Localidad", "Palcos ocupados", "Comprometido", "Recaudado", "Pendiente"];
  headers.forEach((h, i) => {
    const cell = sheet.getCell(r, i + 1);
    cell.value = h;
    cell.font = { bold: true };
    cell.border = { bottom: { style: "thin" } };
  });
  r++;
  for (const loc of resumen.porLocalidad) {
    sheet.getRow(r).values = [
      loc.nombre,
      `${loc.palcosOcupados} / ${loc.palcosTotal}`,
      loc.comprometido,
      loc.recaudado,
      loc.pendiente,
    ];
    [3, 4, 5].forEach((c) => (sheet.getCell(r, c).numFmt = CURRENCY_FORMAT));
    sheet.getCell(r, 2).alignment = { horizontal: "right" };
    r++;
  }
  r++;

  seccion("Evaluación del evento");
  const texto = (label: string, value: string) => {
    sheet.getCell(r, 1).value = label;
    sheet.getCell(r, 1).font = { bold: true };
    sheet.getCell(r, 1).alignment = { vertical: "top" };
    sheet.mergeCells(r, 2, r, 5);
    const cell = sheet.getCell(r, 2);
    cell.value = value || "—";
    cell.alignment = { wrapText: true, vertical: "top" };
    // Alto aproximado para que el texto largo quede visible sin ajustar a mano.
    const lineas = value
      .split("\n")
      .reduce((n, linea) => n + Math.max(1, Math.ceil(linea.length / 80)), 0);
    sheet.getRow(r).height = Math.max(18, lineas * 15);
    r++;
  };
  texto(
    "Calificación",
    cierre ? `${cierre.calificacion} / 5 — ${CALIFICACION_LABEL[cierre.calificacion] ?? ""}` : "",
  );
  texto("¿Cómo estuvo el evento?", cierre?.resumen ?? "");
  texto("Puntos de mejora", cierre?.puntosMejora ?? "");

  agregarHojasVentas(workbook, params);
  agregarHojaMovimientos(workbook, "Gastos", params.gastos);
  agregarHojaMovimientos(workbook, "Otros ingresos", params.otrosIngresos);
  return workbook;
}

function agregarHojaMovimientos(
  workbook: ExcelJS.Workbook,
  nombre: string,
  movimientos: { fecha: string; descripcion: string; monto: number }[],
) {
  const sheet = workbook.addWorksheet(nombre);
  sheet.columns = [
    { header: "Fecha", key: "fecha", width: 14 },
    { header: "Descripción", key: "descripcion", width: 40 },
    { header: "Valor", key: "monto", width: 16 },
  ];
  styleHeaderRow(sheet.getRow(1));
  for (const m of [...movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const row = sheet.addRow({ fecha: m.fecha, descripcion: m.descripcion, monto: m.monto });
    applyCurrencyFormat(row, ["monto"]);
  }
  const total = sheet.addRow({ descripcion: "Total", monto: movimientos.reduce((s, m) => s + m.monto, 0) });
  total.font = { bold: true };
  applyCurrencyFormat(total, ["monto"]);
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

/** Genera el reporte de cierre y dispara su descarga como .xlsx. */
export async function descargarReporteCierre(params: ReporteCierreParams): Promise<void> {
  const workbook = buildReporteCierreWorkbook(params);
  const buffer = await workbook.xlsx.writeBuffer();
  descargarWorkbook(buffer as ArrayBuffer, `cierre-${slugify(params.eventoNombre)}-${fechaHoy()}.xlsx`);
}
