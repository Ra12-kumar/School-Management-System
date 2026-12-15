// Calendar dates are held as midnight UTC. "Today" is the school day in India.
export const today = (timeZone = 'Asia/Kolkata') =>
  new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}T00:00:00Z`);

export const isoDate = (date) => date.toISOString().slice(0, 10);

export const addDays = (date, days) => new Date(date.getTime() + days * 86_400_000);

// Keeps the day of month where it exists: 31 January plus one month is 28 or 29 February.
export function addMonths(date, months) {
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(date.getUTCDate(), last));
  return first;
}
