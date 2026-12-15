export function getTodayWib(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getDayOfWeekWib(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  // Date.UTC avoids local server timezone offset issues
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
