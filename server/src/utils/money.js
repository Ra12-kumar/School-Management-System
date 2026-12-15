// Arithmetic is done in whole paise. Values travel and are stored as decimals with two places.
export const toPaise = (value) => Math.round(Number(value ?? 0) * 100);
export const fromPaise = (paise) => (paise / 100).toFixed(2);
export const rupees = (value) => `Rs ${Number(value ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
