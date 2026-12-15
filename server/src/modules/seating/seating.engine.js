// Pure seating logic, no database.
// students: [{ id, classOrder, sectionId, rollNo }], rooms: [{ classroomId, benches, perBench }] in filling order.

const byRoll = (a, b) => a.classOrder - b.classOrder || a.sectionId.localeCompare(b.sectionId) || a.rollNo - b.rollNo;

export const requiredBenches = (students, perBench) => Math.ceil(students / perBench);
export const capacityOf = (rooms) => rooms.reduce((n, r) => n + r.benches * r.perBench, 0);

const benchList = (rooms) =>
  rooms.flatMap((r) => Array.from({ length: r.benches }, (_, i) => ({ classroomId: r.classroomId, benchNo: i + 1, size: r.perBench })));

// Deals one student at a time from the largest remaining group that is not already on the bench,
// so neighbours come from different sections for as long as the numbers allow.
function fillMixed(benches, groups) {
  const seats = [];
  for (const bench of benches) {
    const used = new Set();
    for (let seatNo = 1; seatNo <= bench.size; seatNo += 1) {
      const open = groups.filter((g) => g.list.length);
      if (!open.length) return seats;
      const fresh = open.filter((g) => !used.has(g.key));
      const pick = (fresh.length ? fresh : open).reduce((best, g) => (g.list.length > best.list.length ? g : best));
      used.add(pick.key);
      seats.push({ studentId: pick.list.shift().id, classroomId: bench.classroomId, benchNo: bench.benchNo, seatNo });
    }
  }
  return seats;
}

// Fills seats in list order. With newBenchPer, each new group starts on a fresh bench.
function fillInOrder(benches, students, newBenchPer) {
  const seats = [];
  let bench = 0;
  let seatNo = 1;
  let group;
  for (const s of students) {
    const key = newBenchPer?.(s);
    if (newBenchPer && group !== undefined && key !== group && seatNo > 1) {
      bench += 1;
      seatNo = 1;
    }
    group = key;
    if (bench >= benches.length) return null;
    seats.push({ studentId: s.id, classroomId: benches[bench].classroomId, benchNo: benches[bench].benchNo, seatNo });
    seatNo += 1;
    if (seatNo > benches[bench].size) {
      bench += 1;
      seatNo = 1;
    }
  }
  return seats;
}

export function arrange(students, rooms, strategy, sectionOrder = []) {
  const benches = benchList(rooms);
  const sorted = [...students].sort(byRoll);
  if (students.length > capacityOf(rooms)) return null;

  switch (strategy) {
    case 'MIXED': {
      const groups = [...Map.groupBy(sorted, (s) => s.sectionId)].map(([key, list]) => ({ key, list }));
      return fillMixed(benches, groups);
    }
    case 'SECTION_WISE':
      return fillInOrder(benches, sorted, (s) => s.sectionId);
    case 'ALTERNATE_ROLL':
      return fillInOrder(benches, [...sorted.filter((s) => s.rollNo % 2 === 1), ...sorted.filter((s) => s.rollNo % 2 === 0)]);
    case 'CUSTOM': {
      // Sections in the order the exam office chose.
      const rank = new Map(sectionOrder.map((id, i) => [id, i]));
      return fillInOrder(benches, [...sorted].sort((a, b) => (rank.get(a.sectionId) ?? 999) - (rank.get(b.sectionId) ?? 999)));
    }
    default:
      return fillInOrder(benches, sorted);
  }
}
