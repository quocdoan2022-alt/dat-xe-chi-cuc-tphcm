export function getTodayDateStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getTomorrowDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [datePart, timePart] = iso.split('T');
  if (!datePart || !timePart) return iso;
  const [y, m, d] = datePart.split('-');
  return `${timePart.slice(0, 5)} • ${d}/${m}/${y}`;
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parts = iso.split('T');
  return parts[1] ? parts[1].slice(0, 5) : iso;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const datePart = iso.split('T')[0];
  const [y, m, d] = datePart.split('-');
  return `${d}/${m}/${y}`;
}

export function formatVND(amount: number | null | undefined): string {
  if (!amount) return '0 đ';
  return `${Number(amount).toLocaleString('vi-VN')} đ`;
}

export function formatKm(km: number | null | undefined): string {
  if (km == null) return '—';
  return `${Number(km).toLocaleString('vi-VN')} km`;
}
