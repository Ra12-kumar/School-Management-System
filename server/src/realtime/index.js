// Live updates. A signal says only which area changed; the browser then re-reads it through the
// API, which applies the same permission checks as any other request. No records travel here.
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { verifyAccessToken } from '../modules/auth/auth.tokens.js';
import { loadAuth } from '../middleware/authenticate.js';

// Who is told about each area: anyone holding one of the listed permissions.
const AUDIENCE = {
  admissions: ['admissions.manage', 'analytics.read'],
  students: ['students.read', 'students.manage', 'self.read', 'children.read', 'analytics.read'],
  attendance: ['attendance.mark', 'attendance.manage', 'self.read', 'children.read', 'analytics.read'],
  fees: ['fees.collect', 'fees.reports', 'self.read', 'children.read', 'analytics.read'],
  timetable: ['timetable.manage', 'timetable.read_own', 'children.read'],
  exams: ['exams.manage', 'marks.enter', 'self.read', 'children.read'],
  homework: ['homework.manage', 'self.read', 'children.read'],
  events: null,
  messages: null,
};

let io = null;
const room = (schoolId, part) => `school:${schoolId}:${part}`;

export function publish(schoolId, area) {
  if (!io || !(area in AUDIENCE)) return;
  const rooms = AUDIENCE[area] ? AUDIENCE[area].map((p) => room(schoolId, `perm:${p}`)) : [room(schoolId, 'all')];
  io.to(rooms).emit('changed', { area });
}

export function attachRealtime(server, { adapter } = {}) {
  io = new Server(server, {
    path: '/socket.io',
    serveClient: false,
    cors: { origin: env.APP_ORIGIN, credentials: true },
    maxHttpBufferSize: 1_000,
    ...(adapter && { adapter }),
  });

  io.use(async (socket, next) => {
    try {
      const claims = verifyAccessToken(String(socket.handshake.auth?.token ?? ''));
      socket.data.auth = await loadAuth(claims);
      socket.data.expiresAt = claims.exp * 1000;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { auth, expiresAt } = socket.data;
    // The server chooses the rooms. Clients cannot ask to join any.
    socket.join([room(auth.schoolId, 'all'), ...[...auth.permissions].map((p) => room(auth.schoolId, `perm:${p}`))]);
    // The connection lasts only as long as the token that opened it.
    const timer = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    socket.on('disconnect', () => clearTimeout(timer));
  });
  logger.info('live updates ready');
  return io;
}

// Which areas a successful write under each API path affects.
const BY_PATH = {
  admissions: ['admissions', 'students', 'messages'],
  students: ['students'],
  'class-enrolment': ['admissions', 'students', 'messages'],
  documents: ['admissions', 'students'],
  attendance: ['attendance', 'messages'],
  fees: ['fees', 'messages'],
  timetables: ['timetable'],
  exams: ['exams', 'messages'],
  seating: ['exams'],
  homework: ['homework'],
  events: ['events', 'messages'],
  gallery: ['events'],
  notifications: ['messages'],
  payroll: ['messages'],
};

export const areasFor = (path) => BY_PATH[path.split('/')[1]] ?? [];

// Runs after the response, so the change is committed before anyone is told about it.
export function announceChanges(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const areas = areasFor(req.path);
  res.on('finish', () => {
    if (res.statusCode < 400 && req.auth) for (const area of areas) publish(req.auth.schoolId, area);
  });
  next();
}
