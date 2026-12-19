/**
 * Dashboard revenue in pt-BR with an ASCII space after R$
 * (`R$ 350,00`, `R$ 1.234,56`), matching the F06 contract.
 */
export function formatDashboardRevenue(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.max(0, Math.trunc(cents)) : 0;
  const whole = Math.floor(safe / 100);
  const frac = String(safe % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${grouped},${frac}`;
}
