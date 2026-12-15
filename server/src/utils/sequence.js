// Gap free per school counters. The row lock lasts until the surrounding transaction ends.
export async function nextNumber(tx, schoolId, key) {
  const [row] = await tx.$queryRaw`
    INSERT INTO sequences (school_id, key, value) VALUES (${schoolId}::uuid, ${key}, 1)
    ON CONFLICT (school_id, key) DO UPDATE SET value = sequences.value + 1
    RETURNING value`;
  return row.value;
}
export const formatNumber = (prefix, value, width = 4) => `${prefix}-${String(value).padStart(width, '0')}`;
