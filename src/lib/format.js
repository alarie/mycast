export function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function minutes(seconds) {
  return `${Math.max(1, Math.round(seconds / 60))} min`;
}

export function ago(iso, now = Date.now()) {
  const mins = Math.floor((now - Date.parse(iso)) / 60000);
  if (Number.isNaN(mins)) return '';
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`;
  return `${Math.floor(mins / 1440)} d ago`;
}
