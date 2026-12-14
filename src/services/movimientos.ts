import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/config";
import type { GastoDoc } from "../types";

/** Movimiento de dinero simple de un evento: fecha, descripción y valor (gastos u otros ingresos). */
export type MovimientoDoc = GastoDoc;
export type Movimiento = MovimientoDoc & { id: string };
export type MovimientoInput = Pick<MovimientoDoc, "fecha" | "descripcion" | "monto">;

/** Subcolección del evento donde se guarda cada tipo de movimiento. */
export type ColeccionMovimientos = "expenses" | "otherIncomes";

function movimientosCol(eventId: string, coleccion: ColeccionMovimientos) {
  return collection(db, "events", eventId, coleccion);
}

export function listenMovimientos(
  eventId: string,
  coleccion: ColeccionMovimientos,
  cb: (movimientos: Movimiento[]) => void,
) {
  // Un solo orderBy evita requerir un índice compuesto; el desempate por createdAt se hace en cliente.
  const q = query(movimientosCol(eventId, coleccion), orderBy("fecha", "desc"));
  return onSnapshot(q, (snap) => {
    const movimientos = snap.docs.map((d) => ({ id: d.id, ...(d.data() as MovimientoDoc) }));
    movimientos.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.createdAt - a.createdAt);
    cb(movimientos);
  });
}

export async function createMovimiento(
  eventId: string,
  coleccion: ColeccionMovimientos,
  data: MovimientoInput,
) {
  await addDoc(movimientosCol(eventId, coleccion), {
    ...data,
    createdAt: Date.now(),
  } satisfies MovimientoDoc);
}

export async function updateMovimiento(
  eventId: string,
  coleccion: ColeccionMovimientos,
  id: string,
  data: MovimientoInput,
) {
  await updateDoc(doc(db, "events", eventId, coleccion, id), data);
}

export async function deleteMovimiento(eventId: string, coleccion: ColeccionMovimientos, id: string) {
  await deleteDoc(doc(db, "events", eventId, coleccion, id));
}
