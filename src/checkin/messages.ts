export const CHECKIN_MESSAGES = {
  invalid: "Ingresso inválido para este evento",
  cancelledEvent: "Evento cancelado",
  notConfirmed: "Ingresso não confirmado",
  alreadyUsed: "Ingresso já utilizado",
  allowed: "Entrada liberada",
} as const;

export type CheckInMessage =
  (typeof CHECKIN_MESSAGES)[keyof typeof CHECKIN_MESSAGES];
