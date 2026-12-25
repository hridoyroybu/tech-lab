import crypto from 'crypto';
// The "minio" package is a generic S3 client; the store itself is SeaweedFS's S3 API.
import { Client as Minio } from 'minio';
import type { Readable } from 'stream';
import { config } from '../../config';
import { catalog } from '../../platform/db';
import { HttpError, badRequest, notFound } from '../../lib/errors';
import { uuidv7 } from '../../lib/uuid';

/**
 * Files lab: big uploads straight to object storage, shared through a CDN.
 *
 *   1. POST /files/uploads            → S3 multipart upload started; file row UPLOADING
 *   2. GET  /files/uploads/:id/parts  → which parts the store already has + presigned
 *                                       PUT URLs for the missing ones (this is "resume")
 *   3. browser PUTs each 5 MiB part straight to the object store (bytes never pass through the API)
 *   4. POST /files/uploads/:id/complete → parts stitched together; READY
 *   5. POST /files/:id/shares {ttl_s} → random token, only its hash stored
 *   6. GET  /s/:token (public, via the CDN) → streamed from the object store with
 *      Cache-Control max-age ≤ the link's remaining lifetime
 */

const PART_SIZE = 5 * 1024 * 1024;          // S3 minimum for all but the last part
const MAX_FILE = 200 * 1024 * 1024;         // keep the lab laptop-sized
const URL_TTL_S = 15 * 60;
const MAX_CDN_AGE_S = 60;                   // also bounds how long a revoked link can live in the CDN

let internal: Minio | null = null;
let presigner: Minio | null = null;
let bucketReady = false;

function endpoint(url: string) {
  const u = new URL(url);
  return { endPoint: u.hostname, port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)), useSSL: u.protocol === 'https:' };
}

function clients(): { s3: Minio; signer: Minio } {
  if (!config.FILES_S3_URL) throw new HttpError(503, 'FILES_DISABLED', 'File storage is not configured (start the "files" compose profile)');
  if (!internal) {
    const creds = { accessKey: config.FILES_S3_ACCESS_KEY, secretKey: config.FILES_S3_SECRET_KEY, region: 'us-east-1' };
    internal = new Minio({ ...endpoint(config.FILES_S3_URL), ...creds });
    // Presigned URLs are used by the browser, so they must name the host it can reach.
    // Signing is local (no request), so this client never connects anywhere.
    presigner = new Minio({ ...endpoint(config.FILES_PUBLIC_S3_URL || config.FILES_S3_URL), ...creds });
  }
  return { s3: internal, signer: presigner! };
}

async function s3(): Promise<{ s3: Minio; signer: Minio }> {
  const c = clients();
  if (!bucketReady) {
    try {
      if (!(await c.s3.bucketExists(config.FILES_BUCKET))) await c.s3.makeBucket(config.FILES_BUCKET, 'us-east-1');
    } catch (err) {
      throw new HttpError(503, 'FILES_UNAVAILABLE', `Object storage unreachable: ${(err as Error).message}`);
    }
    bucketReady = true;
  }
  return c;
}

interface FileRow {
  file_id: string; owner: string; name: string; content_type: string; size_bytes: string;
  part_size: number; parts_total: number; object_key: string; upload_id: string | null;
  status: 'UPLOADING' | 'READY'; etag: string | null; created_at: Date; completed_at: Date | null;
}

const view = (f: FileRow) => ({
  file_id: f.file_id, name: f.name, content_type: f.content_type, size_bytes: Number(f.size_bytes),
  part_size: f.part_size, parts_total: f.parts_total, status: f.status, created_at: f.created_at, completed_at: f.completed_at,
});

async function ownFile(owner: string, fileId: string): Promise<FileRow> {
  const { rows } = await catalog().query<FileRow>('SELECT * FROM files WHERE file_id = $1', [fileId]);
  if (!rows[0] || rows[0].owner !== owner) throw notFound('File');
  return rows[0];
}

async function uploadedParts(f: FileRow) {
  const { s3: c } = await s3();
  const parts = await (c as unknown as { listParts(b: string, o: string, u: string): Promise<{ part: number; etag: string; size: number }[]> })
    .listParts(config.FILES_BUCKET, f.object_key, f.upload_id!);
  return parts.sort((a, b) => a.part - b.part);
}

export async function startUpload(owner: string, name: string, sizeBytes: number, contentType: string) {
  if (!name || name.length > 200 || /[\\/\0]/.test(name)) throw badRequest('name is required (max 200 chars, no slashes)');
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE) throw badRequest(`size_bytes must be 1..${MAX_FILE}`);
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(contentType)) throw badRequest('content_type must look like type/subtype');
  const { s3: c } = await s3();
  const fileId = uuidv7();
  const objectKey = `${owner.replace(/[^\w-]/g, '_').slice(0, 64)}/${fileId}`;
  const uploadId = await c.initiateNewMultipartUpload(config.FILES_BUCKET, objectKey, { 'Content-Type': contentType });
  const partsTotal = Math.ceil(sizeBytes / PART_SIZE);
  const { rows } = await catalog().query<FileRow>(
    `INSERT INTO files (file_id, owner, name, content_type, size_bytes, part_size, parts_total, object_key, upload_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [fileId, owner, name, contentType, sizeBytes, PART_SIZE, partsTotal, objectKey, uploadId]);
  return view(rows[0]!);
}

/** Resume point: parts already stored + fresh presigned URLs for the rest. */
export async function uploadPlan(owner: string, fileId: string) {
  const f = await ownFile(owner, fileId);
  if (f.status !== 'UPLOADING') throw new HttpError(409, 'ALREADY_COMPLETE', 'Upload already completed');
  const done = await uploadedParts(f);
  const doneSet = new Set(done.map(p => p.part));
  const { signer } = await s3();
  const missing = [];
  for (let n = 1; n <= f.parts_total; n++) {
    if (doneSet.has(n)) continue;
    const url = await signer.presignedUrl('PUT', config.FILES_BUCKET, f.object_key, URL_TTL_S,
      { partNumber: String(n), uploadId: f.upload_id! });
    const start = (n - 1) * f.part_size;
    missing.push({ part: n, start, end: Math.min(start + f.part_size, Number(f.size_bytes)), url });
  }
  return { ...view(f), uploaded: done.map(p => ({ part: p.part, size: p.size })), missing, url_expires_in_s: URL_TTL_S };
}

export async function completeUpload(owner: string, fileId: string) {
  const f = await ownFile(owner, fileId);
  if (f.status === 'READY') return view(f);
  const parts = await uploadedParts(f);
  if (parts.length !== f.parts_total) {
    throw new HttpError(409, 'PARTS_MISSING', `${parts.length}/${f.parts_total} parts uploaded`, {
      missing: Array.from({ length: f.parts_total }, (_, i) => i + 1).filter(n => !parts.some(p => p.part === n)),
    });
  }
  const total = parts.reduce((s, p) => s + p.size, 0);
  if (total !== Number(f.size_bytes)) throw new HttpError(409, 'SIZE_MISMATCH', `uploaded ${total} bytes, expected ${f.size_bytes}`);
  const { s3: c } = await s3();
  const res = await c.completeMultipartUpload(config.FILES_BUCKET, f.object_key, f.upload_id!,
    parts.map(p => ({ part: p.part, etag: p.etag })));
  const { rows } = await catalog().query<FileRow>(
    `UPDATE files SET status = 'READY', etag = $2, upload_id = NULL, completed_at = now() WHERE file_id = $1 RETURNING *`,
    [fileId, res.etag]);
  return view(rows[0]!);
}

export async function listFiles(owner: string) {
  const { rows } = await catalog().query<FileRow>('SELECT * FROM files WHERE owner = $1 ORDER BY created_at DESC LIMIT 50', [owner]);
  return rows.map(view);
}

export async function deleteFile(owner: string, fileId: string) {
  const f = await ownFile(owner, fileId);
  const { s3: c } = await s3();
  if (f.status === 'UPLOADING' && f.upload_id) await c.abortMultipartUpload(config.FILES_BUCKET, f.object_key, f.upload_id).catch(() => undefined);
  else await c.removeObject(config.FILES_BUCKET, f.object_key);
  await catalog().query('DELETE FROM files WHERE file_id = $1', [fileId]);
}

const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest();

export async function createShare(owner: string, fileId: string, ttlS: number) {
  const f = await ownFile(owner, fileId);
  if (f.status !== 'READY') throw new HttpError(409, 'NOT_READY', 'Finish the upload first');
  if (!Number.isInteger(ttlS) || ttlS < 5 || ttlS > 7 * 24 * 3600) throw badRequest('ttl_s must be 5..604800');
  const token = crypto.randomBytes(24).toString('base64url');
  const { rows } = await catalog().query<{ expires_at: Date }>(
    `INSERT INTO file_shares (token_hash, file_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))
     RETURNING expires_at`, [hashToken(token), fileId, ttlS]);
  return {
    token,
    expires_at: rows[0]!.expires_at,
    cdn_url: `${config.FILES_CDN_PUBLIC_URL}/s/${token}`,
  };
}

export async function revokeShares(owner: string, fileId: string) {
  await ownFile(owner, fileId);
  const r = await catalog().query('UPDATE file_shares SET revoked_at = now() WHERE file_id = $1 AND revoked_at IS NULL', [fileId]);
  return { revoked: r.rowCount ?? 0, note: `A CDN may keep serving a cached copy for up to ${MAX_CDN_AGE_S} s` };
}

/** Public download by share token (what the CDN fetches on a miss). */
export async function openShared(token: string): Promise<{ stream: Readable; file: FileRow; maxAgeS: number }> {
  if (!/^[\w-]{20,64}$/.test(token)) throw notFound('Link');
  const { rows } = await catalog().query<FileRow & { expires_at: Date; revoked_at: Date | null; remaining_s: number }>(
    `SELECT f.*, s.expires_at, s.revoked_at, extract(epoch FROM s.expires_at - now())::int AS remaining_s
       FROM file_shares s JOIN files f USING (file_id) WHERE s.token_hash = $1`, [hashToken(token)]);
  const row = rows[0];
  if (!row) throw notFound('Link');
  if (row.revoked_at || row.remaining_s <= 0) throw new HttpError(410, 'LINK_EXPIRED', 'This link has expired or was revoked');
  const { s3: c } = await s3();
  const stream = await c.getObject(config.FILES_BUCKET, row.object_key);
  return { stream, file: row, maxAgeS: Math.max(0, Math.min(row.remaining_s, MAX_CDN_AGE_S)) };
}
