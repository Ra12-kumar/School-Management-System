// Benches and seats are real rows so that examination seating can point at them.
export async function rebuildSeats(tx, auth, room, before) {
  if (before && before.benchCount === room.benchCount && before.studentsPerBench === room.studentsPerBench) return;
  const { schoolId } = auth;
  await tx.bench.deleteMany({ where: { schoolId, classroomId: room.id } });
  await tx.bench.createMany({
    data: Array.from({ length: room.benchCount }, (_, i) => ({ schoolId, classroomId: room.id, number: i + 1 })),
  });
  const benches = await tx.bench.findMany({ where: { schoolId, classroomId: room.id }, select: { id: true } });
  await tx.benchSeat.createMany({
    data: benches.flatMap((b) => Array.from({ length: room.studentsPerBench }, (_, i) => ({ schoolId, benchId: b.id, position: i + 1 }))),
  });
}
