const dateTime = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatDateTime = (value) => (value ? dateTime.format(new Date(value)) : 'Never');

const ACRONYMS = { UPI: 'UPI', SMS: 'SMS', PTM: 'PTM', WHATSAPP: 'WhatsApp' };
export const labelOf = (value) => {
  if (ACRONYMS[value]) return ACRONYMS[value];
  const text = String(value).replaceAll('_', ' ').replaceAll('.', ': ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Calendar dates have no time zone, so they are read and shown in UTC.
const dateOnly = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatDate = (value) => (value ? dateOnly.format(new Date(value)) : '');

const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const formatMoney = (value) => rupee.format(Number(value ?? 0));
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
