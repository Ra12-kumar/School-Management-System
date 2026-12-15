// Private file storage. Files are only reachable through authorised API routes.
// STORAGE_DRIVER=s3 for any S3 compatible service, otherwise the local disk (development only).
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';

const root = resolve(env.STORAGE_DIR || fileURLToPath(new URL('../../storage-data', import.meta.url)));

function localPath(key) {
  const path = resolve(root, key);
  if (!path.startsWith(root + sep)) throw new Error('Invalid storage key');
  return path;
}

const local = {
  async put(key, body) {
    await mkdir(dirname(localPath(key)), { recursive: true });
    await writeFile(localPath(key), body);
  },
  get: (key) => readFile(localPath(key)),
  delete: (key) => rm(localPath(key), { force: true }),
};

let s3Client;
async function s3(command, input) {
  const sdk = await import('@aws-sdk/client-s3');
  s3Client ??= new sdk.S3Client({
    region: env.S3_REGION || 'auto',
    ...(env.S3_ENDPOINT && { endpoint: env.S3_ENDPOINT, forcePathStyle: true }),
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  return s3Client.send(new sdk[command]({ Bucket: env.S3_BUCKET, ...input }));
}
const remote = {
  put: (key, body, mimeType) => s3('PutObjectCommand', { Key: key, Body: body, ContentType: mimeType }),
  get: async (key) => Buffer.from(await (await s3('GetObjectCommand', { Key: key })).Body.transformToByteArray()),
  delete: (key) => s3('DeleteObjectCommand', { Key: key }),
};

export const storage = env.STORAGE_DRIVER === 's3' ? remote : local;
// Keys start with the school id, so one school's files can be listed, backed up or erased alone.
export const newStorageKey = (schoolId, folder, extension) => `${schoolId}/${folder}/${randomUUID()}.${extension}`;
