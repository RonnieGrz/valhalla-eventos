import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/config";
import type { CierreEvento, Evento, EventoDoc } from "../types";
import { deleteLocalityChildren } from "./localities";

const eventsCol = collection(db, "events");

export function listenEvents(cb: (events: Evento[]) => void) {
  const q = query(eventsCol, orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as EventoDoc) })));
  });
}

export async function createEvent(data: Omit<EventoDoc, "createdAt" | "estado">) {
  return addDoc(eventsCol, {
    ...data,
    estado: "activo",
    createdAt: Date.now(),
  } satisfies EventoDoc);
}

export async function updateEvent(eventId: string, data: Partial<EventoDoc>) {
  await updateDoc(doc(db, "events", eventId), data);
}

/** Marca el evento como finalizado y guarda la evaluación de cierre. */
export async function finalizarEvento(eventId: string, cierre: Omit<CierreEvento, "finalizadoAt">) {
  await updateDoc(doc(db, "events", eventId), {
    estado: "finalizado",
    cierre: { ...cierre, finalizadoAt: Date.now() } satisfies CierreEvento,
  });
}

/**
 * Actualiza la evaluación de un evento ya finalizado sin cambiar su fecha de cierre. Si el
 * evento se finalizó antes de existir la evaluación (`crear`), la registra con la fecha actual.
 */
export async function actualizarCierreEvento(
  eventId: string,
  cierre: Omit<CierreEvento, "finalizadoAt">,
  crear = false,
) {
  if (crear) {
    await updateDoc(doc(db, "events", eventId), {
      cierre: { ...cierre, finalizadoAt: Date.now() } satisfies CierreEvento,
    });
    return;
  }
  await updateDoc(doc(db, "events", eventId), {
    "cierre.calificacion": cierre.calificacion,
    "cierre.resumen": cierre.resumen,
    "cierre.puntosMejora": cierre.puntosMejora,
  });
}

/** Vuelve a dejar activo un evento finalizado; la evaluación se conserva. */
export async function reabrirEvento(eventId: string) {
  await updateDoc(doc(db, "events", eventId), { estado: "activo" });
}

/**
 * Firestore no borra subcolecciones automáticamente: se borra el árbol completo
 * (localidades -> palcos/boletaSales -> payments) antes que el evento.
 */
export async function deleteEvent(eventId: string) {
  const localitiesSnap = await getDocs(collection(db, "events", eventId, "localities"));

  for (const localityDoc of localitiesSnap.docs) {
    await deleteLocalityChildren(eventId, localityDoc.id);
    await deleteDoc(localityDoc.ref);
  }

  for (const coleccion of ["expenses", "otherIncomes"]) {
    const snap = await getDocs(collection(db, "events", eventId, coleccion));
    for (const movimientoDoc of snap.docs) {
      await deleteDoc(movimientoDoc.ref);
    }
  }

  await deleteDoc(doc(db, "events", eventId));
}
