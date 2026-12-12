import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { google } from 'googleapis';

process.umask(0o077);
export const dataDir = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'youtube-channel-mcp');
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(join(dataDir, 'state.sqlite'));
db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS credentials (id INTEGER PRIMARY KEY, token TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY, channel TEXT NOT NULL, action TEXT NOT NULL, payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', created TEXT NOT NULL, result TEXT
  );
  CREATE TABLE IF NOT EXISTS content_plan (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, format TEXT NOT NULL, notes TEXT NOT NULL,
    planned_at TEXT, status TEXT NOT NULL, video_id TEXT, updated TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS uploads (
    channel TEXT NOT NULL, hash TEXT NOT NULL, status TEXT NOT NULL, video TEXT,
    PRIMARY KEY (channel, hash)
  );
`);

export const scopes = [
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
];

export function oauth() {
  const { YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET } = process.env;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET) {
    throw new Error('YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET are required.');
  }
  return new google.auth.OAuth2(YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET);
}

export function saveToken(token) {
  const previous = db.prepare('SELECT token FROM credentials WHERE id=1').get();
  const combined = { ...(previous ? JSON.parse(previous.token) : {}), ...token };
  db.prepare('INSERT OR REPLACE INTO credentials VALUES (1, ?)').run(JSON.stringify(combined));
}

export function clients() {
  const auth = oauth();
  const saved = db.prepare('SELECT token FROM credentials WHERE id=1').get();
  if (!saved) throw new Error('Run npm run auth to connect your Google account.');
  auth.setCredentials(JSON.parse(saved.token));
  auth.on('tokens', saveToken);
  return {
    data: google.youtube({ version: 'v3', auth }),
    analytics: google.youtubeAnalytics({ version: 'v2', auth }),
  };
}
