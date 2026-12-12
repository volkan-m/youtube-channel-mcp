import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { clients, db } from './config.mjs';

const server = new McpServer({ name: 'youtube-channel-mcp', version: '0.1.0' });
const id = z.string().regex(/^[A-Za-z0-9_-]+$/).max(128);
const page = z.string().optional();
const date = z.iso.date();
const title = z.string().min(1).max(100);
const description = z.string().max(5000);
const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
const tags = z.array(z.string().min(1)).max(100);
const dateTime = z.iso.datetime({ offset: true });
const category = z.string().regex(/^\d+$/);
const file = z.string().min(1);
const metadata = { title, description, tags, categoryId: category, language: z.string().min(2).max(20) };
const readOnly = { readOnlyHint: true, openWorldHint: true };

function tool(name, summary, inputSchema, fn, annotations = readOnly) {
  server.registerTool(name, { description: summary, inputSchema, annotations }, async input => {
    try {
      return { content: [{ type: 'text', text: JSON.stringify(await fn(input), null, 2) }] };
    } catch (error) {
      // Google istemcisinin hata nesnesi yetkilendirme başlıkları içerebilir.
      const apiError = error.response?.data?.error;
      const reason = typeof apiError === 'object' ? apiError.errors?.[0]?.reason : undefined;
      const message = error.response
        ? `Google API hatası (${error.response.status ?? 'bilinmiyor'})${reason ? `: ${reason}` : ''}.`
        : error instanceof OperationError ? error.message : 'İşlem tamamlanamadı. Yerel yapılandırmayı ve bağlantıyı kontrol et.';
      return { isError: true, content: [{ type: 'text', text: message }] };
    }
  });
}

class OperationError extends Error {}

async function channel(data) {
  const { data: result } = await data.channels.list({ mine: true, part: ['id', 'snippet', 'contentDetails', 'statistics'], maxResults: 50 });
  if (result.items?.length !== 1) throw new OperationError('Bu bağlantı tam olarak bir YouTube kanalı döndürmeli.');
  const current = result.items[0];
  const expected = process.env.YOUTUBE_CHANNEL_ID;
  if (expected && current.id !== expected) throw new OperationError('Bağlı kanal YOUTUBE_CHANNEL_ID ile eşleşmiyor.');
  return current;
}

async function ownVideo(data, channelId, video, parts = ['snippet', 'status']) {
  const { data: result } = await data.videos.list({ id: [video], part: [...new Set(['snippet', ...parts])] });
  const item = result.items?.[0];
  if (!item || item.snippet?.channelId !== channelId) throw new OperationError('Video bağlı kanala ait değil veya erişilemiyor.');
  return item;
}

async function media(path, types) {
  if (!process.env.YOUTUBE_MEDIA_ROOT) throw new OperationError('YOUTUBE_MEDIA_ROOT tanımlanmalı.');
  const root = await realpath(process.env.YOUTUBE_MEDIA_ROOT);
  const target = await realpath(resolve(root, path));
  const rel = relative(root, target);
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) || !(await stat(target)).isFile()) {
    throw new OperationError('Dosya izin verilen medya klasöründe olmalı.');
  }
  const mimeType = types[extname(target).toLowerCase()];
  if (!mimeType) throw new OperationError('Bu dosya uzantısı desteklenmiyor.');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(target)) hash.update(chunk);
  return { path: rel, mimeType, hash: hash.digest('hex') };
}

const mediaTypes = {
  upload: { '.mp4': 'video/mp4', '.mov': 'video/quicktime' },
  thumbnail: { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' },
  caption: { '.srt': 'application/octet-stream', '.vtt': 'text/vtt' },
};

const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('upload'), path: file, ...metadata, categoryId: category.default('22'), tags: tags.optional(), language: metadata.language.optional(), madeForKids: z.boolean() }),
  z.object({ type: z.literal('metadata'), videoId, ...Object.fromEntries(Object.entries(metadata).map(([key, value]) => [key, value.optional()])) }),
  z.object({ type: z.literal('publish'), videoId, visibility: z.enum(['public', 'unlisted']) }),
  z.object({ type: z.literal('schedule'), videoId, publishAt: dateTime }),
  z.object({ type: z.literal('thumbnail'), videoId, path: file }),
  z.object({ type: z.literal('caption'), videoId, path: file, language: metadata.language, name: z.string().max(150).default('') }),
  z.object({ type: z.literal('playlist_create'), title, description, visibility: z.enum(['private', 'unlisted', 'public']).default('private') }),
  z.object({ type: z.literal('playlist_add'), playlistId: id, videoId }),
  z.object({ type: z.literal('comment_reply'), videoId, parentId: id, text: z.string().min(1).max(4000) }),
  z.object({ type: z.literal('comment_moderate'), videoId, commentId: id, status: z.enum(['heldForReview', 'published', 'rejected']) }),
]);

tool('channel_overview', 'Bağlı YouTube kanalının bilgilerini ve istatistiklerini gösterir.', {}, async () => channel(clients().data));

tool('video_list', 'Bağlı kanalın yüklemelerini sayfalı olarak listeler.', { pageToken: page }, async ({ pageToken }) => {
  const { data } = clients();
  const current = await channel(data);
  return (await data.playlistItems.list({
    playlistId: current.contentDetails.relatedPlaylists.uploads, part: ['snippet', 'contentDetails', 'status'], maxResults: 50, pageToken,
  })).data;
});

tool('video_status', 'Videonun görünürlüğünü, işleme durumunu ve yayın zamanını döndürür.', { videoId }, async input => {
  const { data } = clients();
  return ownVideo(data, (await channel(data)).id, input.videoId, ['status', 'processingDetails']);
});

tool('playlist_list', 'Bağlı kanalın oynatma listelerini listeler.', { pageToken: page }, async ({ pageToken }) => {
  const { data } = clients();
  const current = await channel(data);
  return (await data.playlists.list({ channelId: current.id, part: ['snippet', 'status', 'contentDetails'], maxResults: 50, pageToken })).data;
});

tool('comment_list', 'Bir videonun yorumlarını ve mevcut yanıt özetlerini listeler.', { videoId, pageToken: page }, async input => {
  const { data } = clients();
  await ownVideo(data, (await channel(data)).id, input.videoId);
  return (await data.commentThreads.list({ ...input, part: ['snippet', 'replies'], maxResults: 50, textFormat: 'plainText' })).data;
});

tool('analytics_report', 'Kanal performansını seçilen tarih aralığı için sorgular.', {
  startDate: date, endDate: date, videoId: videoId.optional(), report: z.enum(['daily', 'traffic', 'retention']).default('daily'),
}, async ({ startDate, endDate, videoId, report }) => {
  if (endDate < startDate) throw new OperationError('Bitiş tarihi başlangıçtan önce olamaz.');
  if (report === 'retention' && !videoId) throw new OperationError('İzleyici tutma raporu tek video gerektirir.');
  const { data, analytics } = clients();
  const current = await channel(data);
  const reports = {
    daily: ['day', 'views,estimatedMinutesWatched,averageViewDuration,subscribersGained,subscribersLost'],
    traffic: ['insightTrafficSourceType', 'views,estimatedMinutesWatched'],
    retention: ['elapsedVideoTimeRatio', 'audienceWatchRatio,relativeRetentionPerformance'],
  };
  const [dimensions, metrics] = reports[report];
  return (await analytics.reports.query({
    ids: `channel==${current.id}`, startDate, endDate, dimensions, metrics,
    ...(videoId ? { filters: `video==${videoId}` } : {}),
  })).data;
});

tool('content_plan_list', 'Yerel içerik takvimini tarihe göre listeler.', {}, async () =>
  db.prepare('SELECT * FROM content_plan ORDER BY planned_at IS NULL, planned_at, updated DESC LIMIT 100').all());

tool('content_plan_save', 'İçerik fikrini veya yayın planını yerel takvime kaydeder.', {
  planId: z.uuid().optional(), title, format: z.enum(['video', 'short', 'live']),
  notes: z.string().max(8000).default(''), plannedAt: dateTime.optional(),
  status: z.enum(['idea', 'production', 'ready', 'scheduled', 'published']).default('idea'),
  videoId: videoId.optional(),
}, async input => {
  const planId = input.planId ?? randomUUID();
  if (input.planId && !db.prepare('SELECT 1 FROM content_plan WHERE id=?').get(planId)) throw new OperationError('İçerik planı bulunamadı.');
  const planned = input.plannedAt ? new Date(input.plannedAt).toISOString() : null;
  const updated = new Date().toISOString();
  db.prepare(`INSERT INTO content_plan VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,format=excluded.format,notes=excluded.notes,
      planned_at=excluded.planned_at,status=excluded.status,video_id=excluded.video_id,updated=excluded.updated`)
    .run(planId, input.title, input.format, input.notes, planned, input.status, input.videoId ?? null, updated);
  return db.prepare('SELECT * FROM content_plan WHERE id=?').get(planId);
}, { readOnlyHint: false, destructiveHint: false, openWorldHint: false });

tool('live_broadcast_list', 'Bağlı kanalın canlı yayın kayıtlarını listeler.', {
  status: z.enum(['all', 'active', 'completed', 'upcoming']).default('upcoming'), pageToken: page,
}, async ({ status, pageToken }) => {
  const { data } = clients();
  await channel(data);
  return (await data.liveBroadcasts.list({
    broadcastStatus: status, broadcastType: 'all', part: ['id', 'snippet', 'status'], maxResults: 50, pageToken,
  })).data;
});

tool('action_draft', 'YouTube yazma işlemi için yerel onay taslağı oluşturur.', { action: actionSchema }, async ({ action }) => {
  const { data } = clients();
  const current = await channel(data);
  if (action.videoId) await ownVideo(data, current.id, action.videoId);
  const asset = action.path ? await media(action.path, mediaTypes[action.type]) : undefined;
  const draft = { id: randomUUID(), channel: current.id, action, asset, status: 'pending', created: new Date().toISOString() };
  db.prepare('INSERT INTO drafts (id,channel,action,payload,created) VALUES (?,?,?,?,?)')
    .run(draft.id, current.id, action.type, JSON.stringify({ action, asset }), draft.created);
  return draft;
}, { readOnlyHint: false, destructiveHint: false, openWorldHint: false });

tool('draft_list', 'Yerel YouTube işlem taslaklarının durumlarını gösterir.', {}, async () =>
  db.prepare('SELECT id, channel, action, status, created, result FROM drafts ORDER BY created DESC LIMIT 50').all());

async function execute(data, current, action, asset) {
  const item = action.videoId ? await ownVideo(data, current.id, action.videoId, ['status', 'processingDetails']) : undefined;
  let attached;
  if (asset) {
    const checked = await media(asset.path, mediaTypes[action.type]);
    if (checked.hash !== asset.hash) throw new OperationError('Dosya onaydan sonra değişmiş.');
    attached = { mimeType: checked.mimeType, body: createReadStream(resolve(process.env.YOUTUBE_MEDIA_ROOT, checked.path)) };
  }

  switch (action.type) {
    case 'upload': {
      const previous = db.prepare('SELECT status,video FROM uploads WHERE channel=? AND hash=?').get(current.id, asset.hash);
      if (previous?.video) {
        attached.body.destroy();
        return { videoId: previous.video, reused: true };
      }
      const claim = db.prepare("INSERT OR IGNORE INTO uploads VALUES (?,?,'running',NULL)").run(current.id, asset.hash);
      if (!claim.changes) {
        attached.body.destroy();
        throw new OperationError('Aynı dosya için önceki yükleme sonucu belirsiz. Yeniden yüklemeden önce Studio’yu kontrol et.');
      }
      try {
        const { data: uploaded } = await data.videos.insert({
          part: ['snippet', 'status'],
          requestBody: {
            snippet: { title: action.title, description: action.description, tags: action.tags, categoryId: action.categoryId, defaultLanguage: action.language },
            status: { privacyStatus: 'private', selfDeclaredMadeForKids: action.madeForKids },
          },
          media: attached, notifySubscribers: false,
        }, { retry: false });
        if (!uploaded.id) throw new OperationError('YouTube video kimliği döndürmedi.');
        db.prepare("UPDATE uploads SET status='done',video=? WHERE channel=? AND hash=?").run(uploaded.id, current.id, asset.hash);
        return { videoId: uploaded.id, status: uploaded.status };
      } finally {
        attached.body.destroy();
      }
    }
    case 'metadata': {
      const old = item.snippet;
      const snippet = {
        title: action.title ?? old.title, description: action.description ?? old.description, tags: action.tags ?? old.tags,
        categoryId: action.categoryId ?? old.categoryId, defaultLanguage: action.language ?? old.defaultLanguage,
        defaultAudioLanguage: old.defaultAudioLanguage,
      };
      return (await data.videos.update({ part: ['snippet'], requestBody: { id: action.videoId, snippet } })).data;
    }
    case 'publish':
    case 'schedule': {
      if (item.processingDetails?.processingStatus !== 'succeeded' && item.status?.uploadStatus !== 'processed') {
        throw new OperationError('Video işleme tamamlanmadan yayınlanamaz.');
      }
      const old = item.status;
      if (action.type === 'schedule' && (old.privacyStatus !== 'private' || Date.parse(action.publishAt) <= Date.now())) {
        throw new OperationError('Zamanlama için video özel olmalı ve tarih gelecekte olmalı.');
      }
      const status = {
        privacyStatus: action.type === 'schedule' ? 'private' : action.visibility,
        publishAt: action.type === 'schedule' ? new Date(action.publishAt).toISOString() : undefined,
        selfDeclaredMadeForKids: old.selfDeclaredMadeForKids,
        containsSyntheticMedia: old.containsSyntheticMedia,
        embeddable: old.embeddable,
        license: old.license,
        publicStatsViewable: old.publicStatsViewable,
      };
      return (await data.videos.update({ part: ['status'], requestBody: { id: action.videoId, status } })).data;
    }
    case 'thumbnail':
      try { return (await data.thumbnails.set({ videoId: action.videoId, media: attached }, { retry: false })).data; }
      finally { attached.body.destroy(); }
    case 'caption':
      try {
        return (await data.captions.insert({
          part: ['snippet'], requestBody: { snippet: { videoId: action.videoId, language: action.language, name: action.name, isDraft: false } }, media: attached,
        }, { retry: false })).data;
      } finally { attached.body.destroy(); }
    case 'playlist_create':
      return (await data.playlists.insert({
        part: ['snippet', 'status'], requestBody: { snippet: { title: action.title, description: action.description }, status: { privacyStatus: action.visibility } },
      }, { retry: false })).data;
    case 'playlist_add': {
      const playlist = (await data.playlists.list({ id: [action.playlistId], part: ['snippet'] })).data.items?.[0];
      if (playlist?.snippet?.channelId !== current.id) throw new OperationError('Oynatma listesi bağlı kanala ait değil.');
      const existing = (await data.playlistItems.list({ playlistId: action.playlistId, videoId: action.videoId, part: ['id'] })).data.items?.[0];
      if (existing) return existing;
      return (await data.playlistItems.insert({
        part: ['snippet'], requestBody: { snippet: { playlistId: action.playlistId, resourceId: { kind: 'youtube#video', videoId: action.videoId } } },
      }, { retry: false })).data;
    }
    case 'comment_reply':
    case 'comment_moderate': {
      const commentId = action.type === 'comment_reply' ? action.parentId : action.commentId;
      const comment = (await data.comments.list({ id: [commentId], part: ['snippet'] })).data.items?.[0];
      if (comment?.snippet?.videoId !== action.videoId) throw new OperationError('Yorum belirtilen videoya ait değil.');
      if (action.type === 'comment_moderate') {
        await data.comments.setModerationStatus({ id: [commentId], moderationStatus: action.status });
        return { commentId, status: action.status };
      }
      return (await data.comments.insert({
        part: ['snippet'], requestBody: { snippet: { parentId: commentId, textOriginal: action.text } },
      }, { retry: false })).data;
    }
  }
}

tool('execute_approved', 'Yerel CLI üzerinden onaylanmış taslağı bağlı YouTube kanalında bir kez uygular.', { draftId: z.uuid() }, async ({ draftId }) => {
  const row = db.prepare('SELECT * FROM drafts WHERE id=?').get(draftId);
  if (!row || row.status !== 'approved') throw new OperationError('Bu taslak yerel CLI üzerinden onaylanmalı.');
  const { data } = clients();
  const current = await channel(data);
  if (current.id !== row.channel) throw new OperationError('Onaylı taslağın hedef kanalı bağlı kanalla eşleşmiyor.');
  const claim = db.prepare("UPDATE drafts SET status='running' WHERE id=? AND status='approved'").run(draftId);
  if (!claim.changes) throw new OperationError('Taslak zaten işleniyor.');
  try {
    const { action, asset } = JSON.parse(row.payload);
    const result = await execute(data, current, action, asset);
    const receipt = { id: result.id, videoId: result.videoId ?? action.videoId, status: result.status, reused: result.reused };
    db.prepare("UPDATE drafts SET status='done',result=? WHERE id=?").run(JSON.stringify(receipt), draftId);
    return receipt;
  } catch (error) {
    db.prepare("UPDATE drafts SET status='needs_review' WHERE id=?").run(draftId);
    throw error;
  }
}, { readOnlyHint: false, destructiveHint: true, openWorldHint: true });

await server.connect(new StdioServerTransport());
