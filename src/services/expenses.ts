import type { Gasto } from "../types";
import {
  createMovimiento,
  deleteMovimiento,
  listenMovimientos,
  updateMovimiento,
  type MovimientoInput,
} from "./movimientos";

export function listenExpenses(eventId: string, cb: (gastos: Gasto[]) => void) {
  return listenMovimientos(eventId, "expenses", cb);
}

export async function createExpense(eventId: string, data: MovimientoInput) {
  await createMovimiento(eventId, "expenses", data);
}

export async function updateExpense(eventId: string, expenseId: string, data: MovimientoInput) {
  await updateMovimiento(eventId, "expenses", expenseId, data);
}

export async function deleteExpense(eventId: string, expenseId: string) {
  await deleteMovimiento(eventId, "expenses", expenseId);
}
