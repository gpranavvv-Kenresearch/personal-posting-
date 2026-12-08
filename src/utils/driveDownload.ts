// Resolves a sheet "Images URL" value to a local file path.
//   - local path (anything that is not a Google Drive URL) -> returned untouched
//   - Google Drive share link -> downloaded to a temp dir via the service account
//     (the file/folder must be shared with the service account email), original
//     filename/extension kept so extension-based routing (.pdf -> LinkedIn
//     document flow) keeps working.
// Caller must invoke cleanup() when done with the file.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { pipeline } from 'stream/promises';
import { google } from 'googleapis';

export interface ResolvedMedia {
  path: string;
  cleanup: () => void;
}

// drive/docs share links AND the googleusercontent image-host form the sheet uses
// (https://lh3.googleusercontent.com/d/<fileId>, also drive.usercontent.google.com).
const DRIVE_HOST = /^https?:\/\/((drive|docs)\.google\.com|drive\.usercontent\.google\.com|lh\d*\.googleusercontent\.com)\//i;

export function isDriveUrl(value: string): boolean {
  return DRIVE_HOST.test(value.trim());
}

function parseDriveFileId(url: string): string | null {
  const byPath = url.match(/\/d\/([A-Za-z0-9_-]{10,})/);
  if (byPath) return byPath[1];
  const byQuery = url.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return byQuery ? byQuery[1] : null;
}

function getDriveClient() {
  const credentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    ? JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON)
    : JSON.parse(fs.readFileSync('.accounts/google-service-account.json', 'utf8'));
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/drive.readonly'],
  });
  return google.drive({ version: 'v3', auth });
}

/** Check a LinkedIn media source before replacing a carousel PDF with a social image. */
export async function isPdfMedia(value: string): Promise<boolean> {
  const raw = (value ?? '').trim();
  if (!raw) return false;
  if (!isDriveUrl(raw)) return /\.pdf(?:[?#]|$)/i.test(raw);
  const fileId = parseDriveFileId(raw);
  if (!fileId) throw new Error(`Could not read a file ID from Drive link: ${raw}`);
  const response = await getDriveClient().files.get({ fileId, fields: 'mimeType,name', supportsAllDrives: true });
  return response.data.mimeType === 'application/pdf' || /\.pdf$/i.test(response.data.name || '');
}

export async function resolveMediaPath(value: string): Promise<ResolvedMedia> {
  const raw = (value ?? '').trim();
  if (!raw) return { path: raw, cleanup: () => {} };
  // Any other http(s) URL can never be a local file — fail clearly instead of ENOENT downstream.
  if (!isDriveUrl(raw)) {
    if (/^https?:\/\//i.test(raw)) throw new Error(`Unsupported image URL (not a Google Drive link): ${raw}`);
    return { path: raw, cleanup: () => {} };
  }

  const fileId = parseDriveFileId(raw);
  if (!fileId) throw new Error(`Could not read a file ID from Drive link: ${raw}`);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drive-media-'));
  const cleanup = () => {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
  };

  try {
    const drive = getDriveClient();
    const meta = await drive.files.get({ fileId, fields: 'name,mimeType', supportsAllDrives: true });
    const name = (meta.data.name || fileId).replace(/[\\/:*?"<>|]/g, '_');
    const dest = path.join(dir, name);

    const res = await drive.files.get(
      { fileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'stream' },
    );
    await pipeline(res.data as NodeJS.ReadableStream, fs.createWriteStream(dest));

    if (fs.statSync(dest).size === 0) throw new Error('downloaded file is empty');
    console.log(`   ☁️ Drive file "${name}" downloaded to temp`);
    return { path: dest, cleanup };
  } catch (err: any) {
    cleanup();
    const code = err?.code ?? err?.response?.status;
    const hint = code === 404 || code === 403
      ? ' — share the file/folder with the service account email (sheet-agent@agentic-494304.iam.gserviceaccount.com)'
      : '';
    throw new Error(`Drive download failed for ${fileId}: ${err?.message ?? err}${hint}`);
  }
}
