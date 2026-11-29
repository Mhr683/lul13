// Pictures and videos of the marketing app: uploads, copies of store product pictures, AI pictures.
// Files sit in data/uploads under random names and are served at /files/<name> so Facebook and
// Instagram can download them while publishing (they must be reachable from the internet).
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { env } from './env';
import { q, newId, now } from './db';

export const uploadsDir = () => path.join(env.dataDir, 'uploads');
export const fileUrl = (file: string) => `${env.publicUrl}/files/${file}`;

export type Media = { id: string; workspace_id: string; kind: 'IMAGE' | 'VIDEO'; file: string | null; url: string | null; source: string; product_id: string | null };

/** Saves a picture as an upright JPEG (Instagram takes only JPEG) and records it */
export async function saveImage(workspaceId: string, buf: Buffer, o: { source: string; productId?: string; prompt?: string }) {
  const jpg = await sharp(buf).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
  const file = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  await fs.promises.writeFile(path.join(uploadsDir(), file), jpg);
  const id = newId('med');
  q.run(
    'INSERT INTO media (id,workspace_id,kind,file,source,product_id,prompt,bytes,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    id,
    workspaceId,
    'IMAGE',
    file,
    o.source,
    o.productId ?? null,
    o.prompt ?? null,
    jpg.length,
    now()
  );
  return { id, url: fileUrl(file) };
}

export async function saveVideo(workspaceId: string, buf: Buffer, ext: 'mp4' | 'mov', o: { source: string; productId?: string }) {
  const file = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  await fs.promises.writeFile(path.join(uploadsDir(), file), buf);
  const id = newId('med');
  q.run('INSERT INTO media (id,workspace_id,kind,file,source,product_id,bytes,created_at) VALUES (?,?,?,?,?,?,?,?)', id, workspaceId, 'VIDEO', file, o.source, o.productId ?? null, buf.length, now());
  return { id, url: fileUrl(file) };
}

/** A video that already has a public address (for example the store's product video) */
export function linkVideo(workspaceId: string, url: string, productId?: string) {
  const id = newId('med');
  q.run('INSERT INTO media (id,workspace_id,kind,url,source,product_id,created_at) VALUES (?,?,?,?,?,?,?)', id, workspaceId, 'VIDEO', url, 'STORE', productId ?? null, now());
  return { id, url };
}

export const mediaUrl = (m: Media) => (m.file ? fileUrl(m.file) : m.url || '');

export function mediaOf(workspaceId: string, ids: string[]): Media[] {
  if (!ids.length) return [];
  const rows = q.all<Media>(`SELECT * FROM media WHERE workspace_id = ? AND id IN (${ids.map(() => '?').join(',')})`, workspaceId, ...ids);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((i) => byId.get(i)).filter(Boolean) as Media[];
}
