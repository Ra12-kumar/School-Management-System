import express from 'express';
import { AppError, badRequest } from '../utils/errors.js';

const MAX_BYTES = 5 * 1024 * 1024;

// The declared type is not trusted: the first bytes must match an allowed format.
const SIGNATURES = [
  { mimeType: 'application/pdf', extension: 'pdf', test: (b) => b.subarray(0, 5).toString() === '%PDF-' },
  { mimeType: 'image/jpeg', extension: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mimeType: 'image/png', extension: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { mimeType: 'image/webp', extension: 'webp', test: (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' },
  { mimeType: 'video/mp4', extension: 'mp4', video: true, test: (b) => b.subarray(4, 8).toString() === 'ftyp' },
];

export function upload({ images = false, video = false, maxBytes = MAX_BYTES } = {}) {
  const read = express.raw({ type: () => true, limit: maxBytes });
  const check = (req, _res, next) => {
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest('Choose a file to upload');
    const type = SIGNATURES.find((s) => s.test(body));
    const allowed = type && (!images || type.mimeType.startsWith('image/') || (video && type.video)) && (video || !type.video);
    if (!allowed) throw new AppError(415, 'UNSUPPORTED_FILE', images ? 'Upload a JPEG, PNG or WebP image' : 'Upload a PDF, JPEG, PNG or WebP file');
    let name = 'file';
    try {
      name = decodeURIComponent(req.get('x-file-name') ?? 'file');
    } catch {
      /* keep the default */
    }
    req.upload = {
      body,
      size: body.length,
      mimeType: type.mimeType,
      extension: type.extension,
      fileName: name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-180),
    };
    next();
  };
  return [read, check];
}

export function sendFile(res, { body, mimeType, fileName }) {
  res.set({
    'Content-Type': mimeType,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(body);
}
