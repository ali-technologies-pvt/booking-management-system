export const formatDuration = (minutes: number) =>
  minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;

/** "30 min" for one length, "30 min to 1 h" when packages differ. */
export const durationRange = (service: {
  durationMin: number;
  packages: { durationMin: number; active: boolean }[];
}) => {
  const lengths = service.packages.filter((p) => p.active).map((p) => p.durationMin);
  if (lengths.length === 0) return formatDuration(service.durationMin);
  const lo = Math.min(...lengths);
  const hi = Math.max(...lengths);
  return lo === hi ? formatDuration(lo) : `${formatDuration(lo)} to ${formatDuration(hi)}`;
};

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayName = (day: number) => weekdays[day] ?? '';

export const clock = (minutes: number, country: string) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (country === 'GB') return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''}${suffix}`;
};
