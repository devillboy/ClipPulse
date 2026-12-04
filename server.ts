import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';

const PORT = 3000;
const app = express();

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 120 * 1024 * 1024 }, // 120MB HD Short cap
});

// ============================================================================
// Multi-Provider AI & Resilient Fallback Engine
// Priority: OpenRouter (multi-model cascade) -> Sarvam AI -> Built-In Engine
// API keys are read strictly from server-side process.env (never hardcoded).
// ============================================================================

const OPENROUTER_MODELS = [
  'anthropic/claude-3.5-sonnet',
  'openai/gpt-4o',
  'google/gemini-2.5-pro',
  'google/gemini-2.5-flash',
  'openai/gpt-4o-mini',
  'meta-llama/llama-3.3-70b-instruct:free',
];

function getOpenRouterKey(): string {
  const k = process.env.OPENROUTER_API_KEY?.trim() || '';
  return k && !k.startsWith('MY_') ? k : '';
}

function getSarvamKey(): string {
  const k = process.env.SARVAM_API_KEY?.trim() || '';
  return k && !k.startsWith('MY_') ? k : '';
}

interface LlmResult {
  text: string;
  provider: string;
}

async function callOpenRouter(
  systemPrompt: string,
  userPrompt: string,
  expectJson: boolean
): Promise<LlmResult | null> {
  const apiKey = getOpenRouterKey();
  if (!apiKey) return null;

  for (const model of OPENROUTER_MODELS) {
    try {
      const body: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.65,
        max_tokens: 2400,
      };
      if (expectJson && !model.endsWith(':free')) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(22_000),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'https://clippulse.studio',
          'X-Title': 'ClipPulse Studio',
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) {
        return { text: content, provider: `OpenRouter (${model.split('/').pop()})` };
      }
    } catch {
      // Automatically cascade to the next model
    }
  }
  return null;
}

async function callSarvamChat(systemPrompt: string, userPrompt: string): Promise<LlmResult | null> {
  const apiKey = getSarvamKey();
  if (!apiKey) return null;

  try {
    const res = await fetch('https://api.sarvam.ai/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(22_000),
      headers: {
        'api-subscription-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'sarvam-m',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.55,
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (content) {
      return { text: content, provider: 'Sarvam AI (sarvam-m)' };
    }
  } catch {
    // Cascade to built-in engine
  }
  return null;
}

async function runStructuredJsonWithFallback<T>(params: {
  systemPrompt: string;
  userPrompt: string;
  preferSarvamFirst?: boolean;
  parse: (rawText: string) => T | null;
  fallback: () => T;
}): Promise<{ data: T; provider: string }> {
  const { systemPrompt, userPrompt, preferSarvamFirst, parse, fallback } = params;

  const order: Array<() => Promise<LlmResult | null>> = preferSarvamFirst
    ? [
        () => callSarvamChat(systemPrompt, userPrompt),
        () => callOpenRouter(systemPrompt, userPrompt, true),
      ]
    : [
        () => callOpenRouter(systemPrompt, userPrompt, true),
        () => callSarvamChat(systemPrompt, userPrompt),
      ];

  for (const attempt of order) {
    const res = await attempt();
    if (res?.text) {
      const parsed = parse(res.text);
      if (parsed !== null) {
        return { data: parsed, provider: res.provider };
      }
    }
  }

  return { data: fallback(), provider: 'ClipPulse Built-In Engine' };
}

// ============================================================================
// In-memory YouTube OAuth session store keyed by opaque session token
// ============================================================================

interface YouTubeSession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  channel: {
    id: string;
    title: string;
    customUrl?: string;
    thumbnailUrl?: string;
    subscriberCount: string;
    viewCount: string;
    videoCount: string;
  };
}

const youtubeSessions = new Map<string, YouTubeSession>();
const pendingOAuthStates = new Map<string, { expiresAt: number; redirectUri: string }>();

function getSessionIdFromReq(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return req.cookies?.cp_yt_sid;
}

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
]);

function extractYouTubeVideoId(rawUrl: string): { videoId: string; canonicalUrl: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(hostname)) {
      return null;
    }
    let videoId = '';
    if (hostname === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }

    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      return null;
    }
    return {
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  } catch {
    return null;
  }
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}

function setSecureCookie(res: Response, name: string, value: string, maxAgeMs: number) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: maxAgeMs,
    path: '/',
  });
}

function verifyMutationCsrf(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'ClipPulse') {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

// ============================================================================
// 1. Multi-Provider AI Health Status (always healthy thanks to fallback chain)
// ============================================================================

app.get('/api/ai/health', (_req: Request, res: Response) => {
  const openrouter = Boolean(getOpenRouterKey());
  const sarvam = Boolean(getSarvamKey());

  const activeEngine = openrouter && sarvam
    ? 'OpenRouter + Sarvam AI (Auto-Fallback)'
    : openrouter
      ? 'OpenRouter Multi-Model + Built-In Engine'
      : sarvam
        ? 'Sarvam AI + Built-In Engine'
        : 'ClipPulse Built-In Engine';

  const note =
    !openrouter && !sarvam
      ? 'Add OPENROUTER_API_KEY and SARVAM_API_KEY in Settings -> Secrets to enable cloud LLM & Sarvam neural voiceovers. Built-in fallback engine is active right now.'
      : !sarvam
        ? 'OpenRouter is connected. Add SARVAM_API_KEY in Settings -> Secrets for neural Hindi/Hinglish/English voiceovers.'
        : !openrouter
          ? 'Sarvam AI is connected. Add OPENROUTER_API_KEY in Settings -> Secrets for multi-model OpenRouter fallback.'
          : 'All AI providers connected with automatic multi-tier fallback.';

  return res.json({
    ok: true,
    activeEngine,
    providers: {
      openrouter,
      sarvam,
      builtInFallback: true,
    },
    note,
  });
});

// ============================================================================
// 2. In-App YouTube Video Discovery & Search (Never leave ClipPulse!)
// Uses connected YouTube Data API v3 when authenticated, with public YouTube
// search parser fallback so creators can search & clip videos immediately.
// ============================================================================

function parseIsoDurationToSec(iso: string): { sec: number; label: string } {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return { sec: 300, label: '5:00' };
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const sec = h * 3600 + m * 60 + s;
  const label =
    h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  return { sec: sec || 300, label };
}

function parseClockDurationToSec(clock: string): number {
  const parts = clock.split(':').map((p) => Number(p.replace(/\D/g, '')));
  if (parts.some((n) => !Number.isFinite(n))) return 360;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 360;
}

function formatCompactViews(raw: string | number | undefined): string {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 'Trending';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M views`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K views`;
  return `${n} views`;
}

function formatRelativeDate(iso: string | undefined): string {
  if (!iso) return 'Recent';
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

interface SearchVideoResult {
  videoId: string;
  url: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  publishedText: string;
  viewCountText: string;
  durationText: string;
  durationSec: number;
  descriptionSnippet?: string;
  source: 'youtube_api' | 'youtube_public';
}

function extractVideosFromYtInitialData(html: string): SearchVideoResult[] {
  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return [];
  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(';</script>', jsonStart);
  if (endIdx === -1) return [];

  try {
    const raw = JSON.parse(html.slice(jsonStart, endIdx));
    const found: SearchVideoResult[] = [];
    const seen = new Set<string>();

    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object' || found.length >= 16) return;
      if (Array.isArray(node)) {
        for (const item of node) walk(item);
        return;
      }
      const rec = node as Record<string, unknown>;
      if (rec.videoRenderer && typeof rec.videoRenderer === 'object') {
        const vr = rec.videoRenderer as Record<string, unknown>;
        const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
        if (/^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
          seen.add(videoId);
          const titleRuns = (vr.title as { runs?: Array<{ text?: string }> })?.runs;
          const title = titleRuns?.map((r) => r.text || '').join('').trim() || 'YouTube Video';
          const ownerRuns = (vr.ownerText as { runs?: Array<{ text?: string }> })?.runs;
          const channelTitle = ownerRuns?.[0]?.text?.trim() || 'YouTube Creator';
          const lengthText = (vr.lengthText as { simpleText?: string })?.simpleText || '8:00';
          const viewCountText =
            (vr.shortViewCountText as { simpleText?: string })?.simpleText ||
            (vr.viewCountText as { simpleText?: string })?.simpleText ||
            'Popular';
          const publishedText =
            (vr.publishedTimeText as { simpleText?: string })?.simpleText || 'Recent';
          const snippetRuns = (
            vr.detailedMetadataSnippets as Array<{
              snippetText?: { runs?: Array<{ text?: string }> };
            }>
          )?.[0]?.snippetText?.runs;
          const descriptionSnippet = snippetRuns?.map((r) => r.text || '').join('').trim() || '';

          found.push({
            videoId,
            url: `https://www.youtube.com/watch?v=${videoId}`,
            title: title.slice(0, 180),
            channelTitle: channelTitle.slice(0, 100),
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            publishedText: publishedText.slice(0, 40),
            viewCountText: viewCountText.slice(0, 40),
            durationText: lengthText.slice(0, 16),
            durationSec: parseClockDurationToSec(lengthText),
            descriptionSnippet: descriptionSnippet.slice(0, 320),
            source: 'youtube_public',
          });
        }
        return;
      }
      for (const val of Object.values(rec)) {
        walk(val);
      }
    };

    walk(raw);
    return found;
  } catch {
    return [];
  }
}

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  try {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q : 'viral podcast clips';
    const q = rawQuery.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 120) || 'viral podcast clips';
    const duration = ['any', 'short', 'medium', 'long'].includes(String(req.query.duration))
      ? String(req.query.duration)
      : 'any';
    const order = ['relevance', 'viewCount', 'date'].includes(String(req.query.order))
      ? String(req.query.order)
      : 'relevance';

    // Tier 1: Connected YouTube Data API v3 (richest stats + exact durations)
    const sessionId = getSessionIdFromReq(req);
    const session = sessionId ? youtubeSessions.get(sessionId) : undefined;
    if (session && session.expiresAt > Date.now()) {
      try {
        const searchParams = new URLSearchParams({
          part: 'snippet',
          type: 'video',
          maxResults: '12',
          q,
          order,
        });
        if (duration !== 'any') searchParams.set('videoDuration', duration);

        const sRes = await fetch(
          `https://www.googleapis.com/youtube/v3/search?${searchParams.toString()}`,
          {
            signal: AbortSignal.timeout(8000),
            headers: { Authorization: `Bearer ${session.accessToken}` },
          }
        );

        if (sRes.ok) {
          const sJson = (await sRes.json()) as {
            items?: Array<{
              id?: { videoId?: string };
              snippet?: {
                title?: string;
                channelTitle?: string;
                description?: string;
                publishedAt?: string;
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
            }>;
          };
          const ids = (sJson.items || [])
            .map((it) => it.id?.videoId)
            .filter((id): id is string => Boolean(id));

          if (ids.length > 0) {
            const detailRes = await fetch(
              `https://www.googleapis.com/youtube/v3/videos?part=contentDetails,statistics&id=${encodeURIComponent(ids.join(','))}`,
              {
                signal: AbortSignal.timeout(8000),
                headers: { Authorization: `Bearer ${session.accessToken}` },
              }
            );
            const detailMap = new Map<
              string,
              { durationSec: number; durationText: string; viewCountText: string }
            >();
            if (detailRes.ok) {
              const dJson = (await detailRes.json()) as {
                items?: Array<{
                  id: string;
                  contentDetails?: { duration?: string };
                  statistics?: { viewCount?: string };
                }>;
              };
              for (const d of dJson.items || []) {
                const parsed = parseIsoDurationToSec(d.contentDetails?.duration || 'PT5M');
                detailMap.set(d.id, {
                  durationSec: parsed.sec,
                  durationText: parsed.label,
                  viewCountText: formatCompactViews(d.statistics?.viewCount),
                });
              }
            }

            const videos: SearchVideoResult[] = (sJson.items || [])
              .filter((it) => Boolean(it.id?.videoId))
              .map((it) => {
                const vid = it.id!.videoId!;
                const stats = detailMap.get(vid);
                return {
                  videoId: vid,
                  url: `https://www.youtube.com/watch?v=${vid}`,
                  title: decodeHtmlEntities(it.snippet?.title || 'YouTube Video').slice(0, 180),
                  channelTitle: decodeHtmlEntities(it.snippet?.channelTitle || 'Creator').slice(0, 100),
                  thumbnailUrl:
                    it.snippet?.thumbnails?.high?.url ||
                    it.snippet?.thumbnails?.medium?.url ||
                    `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                  publishedText: formatRelativeDate(it.snippet?.publishedAt),
                  viewCountText: stats?.viewCountText || 'Trending',
                  durationText: stats?.durationText || '6:00',
                  durationSec: stats?.durationSec || 360,
                  descriptionSnippet: (it.snippet?.description || '').slice(0, 320),
                  source: 'youtube_api',
                };
              });

            return res.json({ videos, source: 'youtube_api', query: q });
          }
        }
      } catch {
        // Fall through seamlessly to public YouTube discovery
      }
    }

    // Tier 2: Public YouTube Search Discovery (strictly allowlisted www.youtube.com host)
    const searchUrl = new URL('https://www.youtube.com/results');
    searchUrl.searchParams.set('search_query', q);
    if (order === 'viewCount') {
      searchUrl.searchParams.set('sp', 'CAM%3D');
    } else if (order === 'date') {
      searchUrl.searchParams.set('sp', 'CAI%3D');
    }

    const htmlRes = await fetch(searchUrl.toString(), {
      signal: AbortSignal.timeout(9000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (htmlRes.ok) {
      const html = await htmlRes.text();
      let videos = extractVideosFromYtInitialData(html);
      if (duration === 'short') {
        videos = videos.filter((v) => v.durationSec <= 240);
      } else if (duration === 'medium') {
        videos = videos.filter((v) => v.durationSec > 240 && v.durationSec <= 1200);
      } else if (duration === 'long') {
        videos = videos.filter((v) => v.durationSec > 1200);
      }
      return res.json({ videos: videos.slice(0, 12), source: 'youtube_public', query: q });
    }

    return res.json({ videos: [], source: 'youtube_public', query: q });
  } catch (error) {
    console.error('YouTube discovery search error:', error);
    return res.status(500).json({ error: 'Unable to search YouTube right now. Please retry.' });
  }
});

// ============================================================================
// 3. Inspect YouTube URL safely (strict host allowlist + official oEmbed)
// ============================================================================

interface YouTubeChapter {
  title: string;
  startSec: number;
}

interface YouTubeHeatmapPeak {
  startSec: number;
  endSec: number;
  intensity: number;
}

interface YouTubeDeepIntel {
  descriptionSnippet: string;
  durationSec: number;
  chapters: YouTubeChapter[];
  heatmapPeaks: YouTubeHeatmapPeak[];
  transcriptSnippet: string;
}

function parseTimestampStringsFromDescription(desc: string): YouTubeChapter[] {
  const results: YouTubeChapter[] = [];
  const lines = desc.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/(?:^|\s)(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—|:]?\s*(.{2,90})/);
    if (!m) continue;
    const h = Number(m[1] || 0);
    const min = Number(m[2] || 0);
    const sec = Number(m[3] || 0);
    const startSec = h * 3600 + min * 60 + sec;
    const title = m[4].trim().replace(/^[-–—|:\s]+/, '').slice(0, 90);
    if (title && !results.some((c) => Math.abs(c.startSec - startSec) < 3)) {
      results.push({ title, startSec });
    }
    if (results.length >= 20) break;
  }
  return results;
}

function pickTopNonOverlappingPeaks(
  rawMarkers: Array<{ startSec: number; durSec: number; intensity: number }>,
  totalDurationSec: number,
  maxPeaks = 6
): YouTubeHeatmapPeak[] {
  if (rawMarkers.length === 0) return [];
  const sorted = [...rawMarkers]
    .filter((m) => m.intensity > 0.15 && m.startSec >= 3)
    .sort((a, b) => b.intensity - a.intensity);

  const picked: YouTubeHeatmapPeak[] = [];
  for (const m of sorted) {
    if (picked.length >= maxPeaks) break;
    const clipStart = Math.max(0, Math.round(m.startSec - 4));
    const clipDur = Math.max(20, Math.min(42, Math.round(m.durSec * 2.2) || 26));
    const clipEnd = Math.min(totalDurationSec > 0 ? totalDurationSec : clipStart + clipDur, clipStart + clipDur);
    if (clipEnd - clipStart < 12) continue;
    const overlaps = picked.some(
      (p) => !(clipEnd <= p.startSec - 8 || clipStart >= p.endSec + 8)
    );
    if (!overlaps) {
      picked.push({
        startSec: clipStart,
        endSec: clipEnd,
        intensity: Number(m.intensity.toFixed(2)),
      });
    }
  }
  return picked.sort((a, b) => a.startSec - b.startSec);
}

async function fetchYouTubeDeepIntelligence(videoId: string): Promise<YouTubeDeepIntel> {
  const empty: YouTubeDeepIntel = {
    descriptionSnippet: '',
    durationSec: 0,
    chapters: [],
    heatmapPeaks: [],
    transcriptSnippet: '',
  };
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return empty;

  try {
    const pageRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!pageRes.ok) return empty;
    const html = await pageRes.text();

    let descriptionSnippet = '';
    let durationSec = 0;
    const chapters: YouTubeChapter[] = [];
    const rawHeat: Array<{ startSec: number; durSec: number; intensity: number }> = [];

    const descMatch = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    if (descMatch?.[1]) {
      descriptionSnippet = descMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').slice(0, 2400);
    }
    const lenMatch = html.match(/"lengthSeconds":"(\d+)"/);
    if (lenMatch?.[1]) {
      const parsedLen = Number(lenMatch[1]);
      if (Number.isFinite(parsedLen) && parsedLen > 0) {
        durationSec = Math.min(parsedLen, 86400);
      }
    }

    const marker = 'var ytInitialData = ';
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      const start = idx + marker.length;
      const end = html.indexOf(';</script>', start);
      if (end !== -1) {
        try {
          const initialData = JSON.parse(html.slice(start, end));
          const walk = (node: unknown) => {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
              for (const item of node) walk(item);
              return;
            }
            const rec = node as Record<string, unknown>;

            if (rec.chapterRenderer && typeof rec.chapterRenderer === 'object') {
              const cr = rec.chapterRenderer as Record<string, unknown>;
              const title = String((cr.title as { simpleText?: string })?.simpleText || '').trim();
              const ms = Number(cr.timeRangeStartMillis || 0);
              if (title && Number.isFinite(ms)) {
                const sec = Math.round(ms / 1000);
                if (!chapters.some((c) => Math.abs(c.startSec - sec) < 2)) {
                  chapters.push({ title: title.slice(0, 100), startSec: sec });
                }
              }
            }

            if (rec.markersList && typeof rec.markersList === 'object') {
              const ml = rec.markersList as {
                markerType?: string;
                markers?: Array<{
                  startMillis?: string | number;
                  durationMillis?: string | number;
                  intensityScoreNormalized?: number;
                }>;
              };
              if (ml.markerType === 'MARKER_TYPE_HEATMAP' && Array.isArray(ml.markers)) {
                for (const mk of ml.markers) {
                  const s = Math.round(Number(mk.startMillis || 0) / 1000);
                  const d = Math.round(Number(mk.durationMillis || 0) / 1000);
                  const score = Number(mk.intensityScoreNormalized || 0);
                  if (Number.isFinite(s) && Number.isFinite(score)) {
                    rawHeat.push({ startSec: s, durSec: Math.max(4, d), intensity: score });
                    if (s + d > durationSec) durationSec = Math.min(86400, s + d);
                  }
                }
              }
            }

            if (
              !descriptionSnippet &&
              rec.attributedDescription &&
              typeof rec.attributedDescription === 'object'
            ) {
              const content = (rec.attributedDescription as { content?: string }).content;
              if (typeof content === 'string' && content.trim()) {
                descriptionSnippet = content.trim().slice(0, 2400);
              }
            }

            for (const val of Object.values(rec)) walk(val);
          };
          walk(initialData);
        } catch {
          // Ignore malformed ytInitialData
        }
      }
    }

    if (chapters.length === 0 && descriptionSnippet) {
      chapters.push(...parseTimestampStringsFromDescription(descriptionSnippet));
    }

    // Attempt to extract real timestamped YouTube timedtext captions when embedded in watch HTML
    let transcriptSnippet = '';
    const captionUrlMatch = html.match(
      /"captionTracks":\[\{"baseUrl":"(https:\\\/\\\/www\.youtube\.com\\\/api\\\/timedtext[^"]+)"/
    );
    if (captionUrlMatch?.[1]) {
      try {
        const decodedTrackUrl = captionUrlMatch[1]
          .replace(/\\u0026/g, '&')
          .replace(/\\\//g, '/');
        const parsedTrack = new URL(decodedTrackUrl);
        if (parsedTrack.hostname === 'www.youtube.com' && parsedTrack.pathname === '/api/timedtext') {
          parsedTrack.searchParams.set('fmt', 'json3');
          const capRes = await fetch(parsedTrack.toString(), {
            signal: AbortSignal.timeout(4500),
            headers: { 'User-Agent': 'ClipPulse/2.0' },
          });
          if (capRes.ok) {
            const capJson = (await capRes.json()) as {
              events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
            };
            const lines: string[] = [];
            for (const ev of capJson.events || []) {
              const text = (ev.segs || [])
                .map((s) => s.utf8 || '')
                .join('')
                .replace(/\s+/g, ' ')
                .trim();
              if (text && text !== '\n') {
                const sec = Math.round((ev.tStartMs || 0) / 1000);
                lines.push(`[${sec}s] ${text}`);
              }
              if (lines.join(' ').length > 3600) break;
            }
            transcriptSnippet = lines.join('\n').slice(0, 3600);
          }
        }
      } catch {
        // Non-fatal: continue with heatmap peaks, chapters & description
      }
    }

    const heatmapPeaks = pickTopNonOverlappingPeaks(rawHeat, durationSec || 600, 6);
    return {
      descriptionSnippet: descriptionSnippet.slice(0, 2400),
      durationSec,
      chapters: chapters.slice(0, 20),
      heatmapPeaks,
      transcriptSnippet,
    };
  } catch {
    return empty;
  }
}

app.post('/api/youtube/inspect', async (req: Request, res: Response) => {
  try {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const extracted = extractYouTubeVideoId(rawUrl);
    if (!extracted) {
      return res.status(400).json({
        error: 'Please enter a valid YouTube video or Shorts URL (youtube.com or youtu.be).',
      });
    }

    const { videoId, canonicalUrl } = extracted;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;

    let title = `YouTube Video (${videoId})`;
    let channelName = 'YouTube Creator';
    const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    const [oembedData, intel] = await Promise.all([
      fetch(oembedUrl, {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'ClipPulse/2.0' },
      })
        .then(async (r) => (r.ok ? ((await r.json()) as { title?: string; author_name?: string }) : null))
        .catch(() => null),
      fetchYouTubeDeepIntelligence(videoId),
    ]);

    if (oembedData?.title) title = oembedData.title.slice(0, 240);
    if (oembedData?.author_name) channelName = oembedData.author_name.slice(0, 140);

    return res.json({
      videoId,
      canonicalUrl,
      title,
      channelName,
      thumbnailUrl,
      durationSec: intel.durationSec || 420,
      descriptionSnippet: intel.descriptionSnippet,
      chapters: intel.chapters,
      heatmapPeaks: intel.heatmapPeaks,
    });
  } catch (error) {
    console.error('YouTube inspect error:', error);
    return res.status(500).json({ error: 'Unable to inspect YouTube URL right now.' });
  }
});

// ============================================================================
// 4. Uploaded Video Audio Transcription (Sarvam Saarika v2.5 + Safe Fallback)
// ============================================================================

app.post('/api/ai/transcribe-video', upload.single('audio'), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file || !file.buffer?.length) {
      return res.status(400).json({ error: 'Audio stream is required for transcription.' });
    }
    if (file.buffer.length > 24 * 1024 * 1024) {
      return res.status(413).json({ error: 'Extracted audio exceeds the 24MB transcription limit.' });
    }

    const sarvamKey = getSarvamKey();
    if (sarvamKey) {
      try {
        const form = new FormData();
        const audioBlob = new Blob([new Uint8Array(file.buffer)], {
          type: file.mimetype || 'audio/wav',
        });
        form.append('file', audioBlob, 'clip-audio.wav');
        form.append('model', 'saarika:v2.5');
        form.append('language_code', 'unknown');

        const sttRes = await fetch('https://api.sarvam.ai/speech-to-text', {
          method: 'POST',
          signal: AbortSignal.timeout(25_000),
          headers: {
            'api-subscription-key': sarvamKey,
          },
          body: form,
        });

        if (sttRes.ok) {
          const data = (await sttRes.json()) as { transcript?: string };
          if (data.transcript?.trim()) {
            return res.json({
              transcript: data.transcript.trim().slice(0, 12000),
              provider: 'Sarvam AI (saarika:v2.5)',
            });
          }
        }
      } catch {
        // Fall through cleanly without crashing clip extraction
      }
    }

    return res.json({
      transcript: '',
      provider: 'metadata_fallback',
    });
  } catch (error) {
    console.error('AI transcribe-video error:', error);
    return res.json({ transcript: '', provider: 'metadata_fallback' });
  }
});

// ============================================================================
// 5. Natural Multilingual AI Voiceover (Sarvam Bulbul v3 + Seamless Chunking)
// ============================================================================

const SARVAM_SPEAKER_MAP: Record<string, string> = {
  Puck: 'shubh',
  Kore: 'priya',
  Fenrir: 'aditya',
  Charon: 'rahul',
  Zephyr: 'ritu',
};

function chunkTextForTts(text: string, maxChars = 480): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return [cleaned];

  const sentences = cleaned.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if ((current + ' ' + s).trim().length <= maxChars) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) chunks.push(current);
      current = s.slice(0, maxChars);
    }
    if (chunks.length >= 3) break;
  }
  if (current && chunks.length < 3) chunks.push(current);
  return chunks.length > 0 ? chunks : [cleaned.slice(0, maxChars)];
}

function concatenateWavBuffers(wavBuffers: Buffer[]): Buffer {
  if (wavBuffers.length === 1) return wavBuffers[0];
  const valid = wavBuffers.filter((b) => b.length > 44);
  if (valid.length === 0) return wavBuffers[0];

  const header = Buffer.from(valid[0].subarray(0, 44));
  const pcmChunks = valid.map((b) => b.subarray(44));
  const totalPcmLen = pcmChunks.reduce((sum, c) => sum + c.length, 0);

  header.writeUInt32LE(36 + totalPcmLen, 4);
  header.writeUInt32LE(totalPcmLen, 40);
  return Buffer.concat([header, ...pcmChunks]);
}

app.post('/api/ai/voiceover', async (req: Request, res: Response) => {
  try {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText) {
      return res.status(400).json({ error: 'Voiceover script text is required.' });
    }

    const voiceName = Object.prototype.hasOwnProperty.call(SARVAM_SPEAKER_MAP, String(req.body?.voiceName))
      ? String(req.body?.voiceName)
      : 'Puck';
    const language = ['en', 'hi', 'hinglish'].includes(String(req.body?.language))
      ? String(req.body?.language)
      : 'en';

    const sarvamKey = getSarvamKey();
    if (!sarvamKey) {
      return res.status(200).json({
        fallbackMode: 'browser_speech',
        voiceName,
        provider: 'Browser Speech Engine',
        message:
          'Add SARVAM_API_KEY in Settings -> Secrets for studio-grade Sarvam Bulbul v3 WAV voiceovers. Using instant browser voiceover preview right now.',
      });
    }

    const targetLanguageCode = language === 'hi' ? 'hi-IN' : 'en-IN';
    const speaker = SARVAM_SPEAKER_MAP[voiceName] || 'shubh';
    const inputs = chunkTextForTts(rawText, 480);

    // Sarvam Bulbul v3 payload (deprecated bulbul:v2 params like pitch/loudness removed)
    const runBulbulV3 = async (useSpeaker: string, includeOptional: boolean) => {
      const payload: Record<string, unknown> = {
        inputs,
        target_language_code: targetLanguageCode,
        speaker: useSpeaker,
        model: 'bulbul:v3',
      };
      if (includeOptional) {
        payload.pace = 1.05;
        payload.speech_sample_rate = 22050;
      }
      return fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        signal: AbortSignal.timeout(25_000),
        headers: {
          'api-subscription-key': sarvamKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
    };

    let activeSpeaker = speaker;
    let ttsRes = await runBulbulV3(activeSpeaker, true);
    if (!ttsRes.ok) {
      // Retry cleanly with default v3 speaker 'shubh' and minimal required parameters
      activeSpeaker = 'shubh';
      ttsRes = await runBulbulV3(activeSpeaker, false);
    }

    if (!ttsRes.ok) {
      const errTxt = await ttsRes.text().catch(() => '');
      console.error('Sarvam TTS bulbul:v3 non-OK:', ttsRes.status, errTxt.slice(0, 200));
      return res.status(200).json({
        fallbackMode: 'browser_speech',
        voiceName,
        provider: 'Browser Speech Engine',
        message: 'Sarvam TTS rate-limited or rejected the request; switched seamlessly to instant browser narration.',
      });
    }

    const ttsJson = (await ttsRes.json()) as { audios?: string[] };
    const audioStrings = Array.isArray(ttsJson.audios) ? ttsJson.audios.filter(Boolean) : [];
    if (audioStrings.length === 0) {
      return res.status(200).json({
        fallbackMode: 'browser_speech',
        voiceName,
        provider: 'Browser Speech Engine',
        message: 'No audio chunks returned; switched seamlessly to browser voiceover.',
      });
    }

    const buffers = audioStrings.map((b64) => Buffer.from(b64, 'base64'));
    const combinedWav = concatenateWavBuffers(buffers);

    return res.json({
      audioBase64: combinedWav.toString('base64'),
      mimeType: 'audio/wav',
      voiceName,
      provider: `Sarvam Bulbul v3 (${activeSpeaker})`,
    });
  } catch (error) {
    console.error('AI voiceover error:', error);
    return res.status(200).json({
      fallbackMode: 'browser_speech',
      voiceName: 'Puck',
      provider: 'Browser Speech Engine',
      message: 'Voiceover service temporarily unreachable; using browser voiceover fallback.',
    });
  }
});

// ============================================================================
// 6. AI Viral Clip Extraction Engine (OpenRouter -> Sarvam -> Built-In Engine)
// ============================================================================

const VALID_MUSIC_IDS = new Set([
  'phonk_drive',
  'lofi_podcast',
  'cinematic_tension',
  'tech_pulse',
  'trap_viral',
  'upbeat_creator',
]);

function buildDeterministicClipsFallback(params: {
  title: string;
  channelName: string;
  descriptionSnippet: string;
  transcriptHint: string;
  durationSec: number;
  clipCount: number;
  language: string;
}): { projectSummary: string; clips: Record<string, unknown>[] } {
  const { title, channelName, descriptionSnippet, transcriptHint, durationSec, clipCount, language } = params;
  const cleanTitle = title.replace(/\|.*$/, '').trim() || 'Viral Creator Breakdown';
  const wordsPool = `${title} ${descriptionSnippet} ${transcriptHint}`
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const topKeywords = Array.from(new Set(wordsPool.map((w) => w.toLowerCase()))).slice(0, 10);
  const primaryTopic = topKeywords[0] || 'creator';
  const secondaryTopic = topKeywords[1] || 'strategy';

  const musicCycle = ['phonk_drive', 'tech_pulse', 'trap_viral', 'cinematic_tension', 'upbeat_creator'];
  const step = Math.max(25, Math.floor(Math.max(90, durationSec) / (clipCount + 1)));

  const templates =
    language === 'hinglish'
      ? [
          {
            angle: 'Secret Hook Breakdown',
            hook: `Bhai 99% log ${cleanTitle} ke baare mein ye ek secret bilkul miss kar dete hain.`,
            body: `Bhai 99% log ${cleanTitle} ke baare mein ye ek secret bilkul miss kar dete hain. Jab humne ${channelName} ka breakdown dekha, toh sabse bada game changer nikla ${primaryTopic} aur ${secondaryTopic} ka timing. Pehle 2 seconds mein pattern interrupt daalo, beech mein sharp cut aur sound effect lagao, aur dekho retention kaise double hota hai. Save kar lo baad mein kaam aayega.`,
            music: 'phonk_drive',
          },
          {
            angle: 'Biggest Mistake Exposed',
            hook: `Ye ek galti aapke ${primaryTopic} results ko roz destroy kar rahi hai.`,
            body: `Ye ek galti aapke ${primaryTopic} results ko roz destroy kar rahi hai. Zyada tar creators sirf surface tips follow karte hain, par real growth tab milti hai jab aap ${cleanTitle} ka core framework step-by-step apply karte ho. Slow intro hatao, seedha value drop karo, aur har 3 second mein visual change rakho. Comment mein batao aapne ye try kiya kya.`,
            music: 'trap_viral',
          },
          {
            angle: '3-Step Fast Blueprint',
            hook: `Sirf 30 seconds mein samjho ${cleanTitle} ka poora viral formula.`,
            body: `Sirf 30 seconds mein samjho ${cleanTitle} ka poora viral formula. Step one: ek bold claim se start karo jo scroll rok de. Step two: ${primaryTopic} par real proof aur numbers dikhao. Step three: loopable ending rakho taaki viewer dobara dekhe. Isi exact pattern se top channels millions views pull kar rahe hain.`,
            music: 'tech_pulse',
          },
          {
            angle: 'Contrarian Hot Take',
            hook: `Sach bolun toh ${primaryTopic} ke baare mein sabne aapko galat bataya hai.`,
            body: `Sach bolun toh ${primaryTopic} ke baare mein sabne aapko galat bataya hai. ${cleanTitle} se sabse badi learning ye hai ki consistency se zyada packaging aur first hook matter karta hai. Ek crisp zoom cut, bold captions, aur crisp whoosh sound effects aapke normal video ko viral machine bana dete hain.`,
            music: 'cinematic_tension',
          },
          {
            angle: 'Actionable Challenge',
            hook: `Agle 7 din ye ${primaryTopic} trick use karo aur difference khud dekho.`,
            body: `Agle 7 din ye ${primaryTopic} trick use karo aur difference khud dekho. ${cleanTitle} ke best takeaways ko daily short format mein convert karo, strong hook banner lagao aur peak evening slot par schedule kar do. Algorithm fresh consistency ko sabse tez push karta hai.`,
            music: 'upbeat_creator',
          },
        ]
      : language === 'hi'
        ? [
            {
              angle: 'मुख्य वायरल रहस्य',
              hook: `99% लोग ${cleanTitle} का यह सबसे बड़ा रहस्य नहीं जानते हैं।`,
              body: `99% लोग ${cleanTitle} का यह सबसे बड़ा रहस्य नहीं जानते हैं। जब आप सही रणनीति और तेज़ एडिटिंग का इस्तेमाल करते हैं, तो पहले 2 सेकंड में दर्शक रुक जाते हैं। स्पष्ट कैप्शन, दमदार साउंड इफेक्ट्स और सटीक हुक आपके वीडियो को वायरल बना सकते हैं। अभी सेव करें।`,
              music: 'phonk_drive',
            },
            {
              angle: 'सबसे बड़ी गलती',
              hook: `यह एक गलती आपके चैनल की ग्रोथ को रोक रही है।`,
              body: `यह एक गलती आपके चैनल की ग्रोथ को रोक रही है। लंबे इंट्रो की जगह सीधे मुख्य बात से शुरुआत करें। ${cleanTitle} से सबसे बड़ी सीख यही है कि हर 3 सेकंड में नया विज़ुअल और स्पष्ट संदेश होना चाहिए।`,
              music: 'tech_pulse',
            },
            {
              angle: '3-स्टेप ब्लूप्रिंट',
              hook: `सिर्फ 30 सेकंड में समझें ${cleanTitle} का पूरा फॉर्मूला।`,
              body: `सिर्फ 30 सेकंड में समझें ${cleanTitle} का पूरा फॉर्मूला। पहला कदम: दमदार शुरुआत। दूसरा कदम: तेज़ गति और बड़े कैप्शन। तीसरा कदम: ऐसा अंत जो वीडियो को दोबारा देखने के लिए प्रेरित करे।`,
              music: 'trap_viral',
            },
            {
              angle: 'तेज़ रणनीति',
              hook: `अगले 7 दिनों तक यह तरीका अपनाएं और फर्क खुद देखें।`,
              body: `अगले 7 दिनों तक यह तरीका अपनाएं और फर्क खुद देखें। नियमित शॉर्ट्स शेड्यूल करें, सही कीवर्ड और हैशटैग लगाएं, और दर्शकों की रिटेंशन को दोगुना करें।`,
              music: 'cinematic_tension',
            },
          ]
        : [
            {
              angle: 'Pattern-Interrupt Secret',
              hook: `99% of people completely miss this hidden detail in ${cleanTitle}.`,
              body: `99% of people completely miss this hidden detail in ${cleanTitle}. When you break down what ${channelName} actually revealed about ${primaryTopic}, the real edge comes down to timing and execution. Cut the slow intro, open on the boldest payoff in the first two seconds, and pair punch-in zooms with crisp sound effects to double watch time.`,
              music: 'phonk_drive',
            },
            {
              angle: 'Costly Mistake Exposed',
              hook: `Stop making this one ${primaryTopic} mistake that kills your momentum.`,
              body: `Stop making this one ${primaryTopic} mistake that kills your momentum. Most people obsess over surface-level tactics while ignoring the core framework inside ${cleanTitle}. Once you flip the sequence and focus on high-leverage ${secondaryTopic}, results compound way faster than working twice as hard.`,
              music: 'trap_viral',
            },
            {
              angle: '3-Step Action Blueprint',
              hook: `Here is the exact 3-step blueprint from ${cleanTitle} in under 30 seconds.`,
              body: `Here is the exact 3-step blueprint from ${cleanTitle} in under 30 seconds. Step one: lead with an unmistakable hook that stops the thumb immediately. Step two: deliver concrete proof around ${primaryTopic} with tight visual pacing. Step three: close with a clean loop back to the opening question so viewers replay.`,
              music: 'tech_pulse',
            },
            {
              angle: 'Contrarian Takeaway',
              hook: `Everything you were told about ${primaryTopic} is backwards — here is why.`,
              body: `Everything you were told about ${primaryTopic} is backwards — here is why. The biggest takeaway from ${cleanTitle} is that clarity beats complexity every single time. Strip away filler, highlight key phrases on screen, and schedule consistently when your audience is most active.`,
              music: 'cinematic_tension',
            },
            {
              angle: '7-Day Rapid Challenge',
              hook: `Try this ${primaryTopic} shift for the next 7 days and watch what happens.`,
              body: `Try this ${primaryTopic} shift for the next 7 days and watch what happens. Take the sharpest insight from ${cleanTitle}, turn it into a tight vertical Short with punchy captions and sound hits, and publish at peak evening hours to trigger rapid algorithmic testing.`,
              music: 'upbeat_creator',
            },
          ];

  const clips = Array.from({ length: clipCount }).map((_, idx) => {
    const tpl = templates[idx % templates.length];
    const startSec = Math.min(Math.max(8, idx * step + 10), Math.max(10, durationSec - 26));
    const endSec = Math.min(durationSec, startSec + 24);
    const baseViral = 93 - idx * 3;
    return {
      title: `${cleanTitle.slice(0, 52)} — ${tpl.angle}`,
      hook: tpl.hook,
      transcript: tpl.body,
      startSec,
      endSec,
      viralScore: baseViral,
      hookScore: Math.min(97, baseViral + 3),
      pacingScore: Math.max(78, baseViral - 2),
      topicVelocity: Math.min(96, baseViral + 1),
      shareability: Math.max(80, baseViral - 1),
      retentionTips: [
        'Keep the 3.5s Hook Banner enabled with a Boom SFX hit on frame 1.',
        'Use Hormozi or Beast Pop captions with rhythmic 3.6s auto-zoom cuts.',
        'Schedule during peak 6:00 PM local audience window with 3–5 niche hashtags.',
      ],
      seoTitle: `${tpl.angle}: ${cleanTitle}`.slice(0, 74),
      seoDescription: `${tpl.hook}\n\nWatch till the end for the full ${primaryTopic} breakdown. Subscribe for daily high-retention Shorts!`,
      hashtags: [
        '#shorts',
        '#viral',
        `#${primaryTopic.replace(/[^a-z0-9]/gi, '') || 'creator'}`,
        `#${secondaryTopic.replace(/[^a-z0-9]/gi, '') || 'growth'}`,
        '#youtubeshorts',
        '#trending',
      ],
      keywords: Array.from(
        new Set(['youtube shorts', 'viral clip', primaryTopic, secondaryTopic, ...topKeywords])
      ).slice(0, 10),
      seoScore: Math.min(96, baseViral + 2),
      recommendedMusicTrackId: tpl.music || musicCycle[idx % musicCycle.length],
    };
  });

  return {
    projectSummary: `Analyzed "${cleanTitle}" (${channelName}) and extracted ${clipCount} high-retention vertical Shorts structured with pattern-interrupt hooks, timed captions, sound effects, and SEO metadata.`,
    clips,
  };
}

app.post('/api/ai/extract-clips', async (req: Request, res: Response) => {
  try {
    const {
      title = 'Untitled Video',
      channelName = 'Creator',
      youtubeUrl = '',
      descriptionSnippet = '',
      transcriptHint = '',
      durationSec = 420,
      clipCount = 4,
      targetPlatform = 'youtube_shorts',
      captionStyle = 'hormozi',
      language = 'en',
      hasRealTranscript = false,
      hasLocalVideo = false,
    } = req.body || {};

    const safeClipCount = Math.min(Math.max(Number(clipCount) || 4, 2), 5);
    const safeLang = ['en', 'hi', 'hinglish'].includes(String(language)) ? String(language) : 'en';

    // Automatically pull REAL YouTube Most-Replayed heatmap peaks, chapters, captions & description
    const ytParsed = youtubeUrl ? extractYouTubeVideoId(String(youtubeUrl)) : null;
    const ytIntel: YouTubeDeepIntel = ytParsed
      ? await fetchYouTubeDeepIntelligence(ytParsed.videoId)
      : { descriptionSnippet: '', durationSec: 0, chapters: [], heatmapPeaks: [], transcriptSnippet: '' };

    const safeDuration = Math.min(
      Math.max(ytIntel.durationSec || Number(durationSec) || 420, 15),
      14400
    );
    const mergedDescription = (ytIntel.descriptionSnippet || String(descriptionSnippet || '')).slice(0, 2200);
    const mergedTranscript = [ytIntel.transcriptSnippet, String(transcriptHint || '')]
      .filter(Boolean)
      .join('\n')
      .slice(0, 4200);
    const hasYouTubeSource = Boolean(ytParsed);

    const chaptersContext =
      ytIntel.chapters.length > 0
        ? `REAL YouTube Chapters (exact timestamps):\n${ytIntel.chapters
            .slice(0, 14)
            .map((c) => `- ${c.startSec}s: ${c.title}`)
            .join('\n')}`
        : '';

    const heatmapContext =
      ytIntel.heatmapPeaks.length > 0
        ? `REAL YouTube "Most Replayed" Viral Peak Windows (cut clips from these exact high-retention timestamps!):\n${ytIntel.heatmapPeaks
            .map(
              (p, i) =>
                `- Peak #${i + 1}: ${p.startSec}s to ${p.endSec}s (audience replay intensity ${Math.round(p.intensity * 100)}%)`
            )
            .join('\n')}`
        : '';

    const langInstruction =
      safeLang === 'hi'
        ? 'Write spoken hooks, captions/scripts, and SEO titles in natural, high-retention Hindi (Devanagari).'
        : safeLang === 'hinglish'
          ? 'Write spoken hooks, captions/scripts, and SEO titles in viral modern Indian Hinglish (Romanized Hindi + English creator tone).'
          : 'Write spoken hooks, captions/scripts, and SEO titles in punchy, scroll-stopping English.';

    const systemPrompt =
      'You are ClipPulse AI Director — the world’s top YouTube Shorts, Reels, and TikTok viral retention strategist. You engineer clips with 3-second pattern-interrupt hooks, open loops, punchy payoff arcs, and exact real-video timestamps anchored to Most-Replayed peaks, chapters, and real spoken transcript lines. Never invent unrelated topics. Return ONLY valid raw JSON with no markdown fences.';

    const userPrompt = [
      `Analyze this REAL source video and cut exactly ${safeClipCount} high-retention vertical clips engineered to maximize 3-second hold rate, watch-through %, and replays on ${targetPlatform === 'instagram_reels' ? 'Instagram Reels' : 'YouTube Shorts'}.`,
      langInstruction,
      `Source Title: ${String(title).slice(0, 240)}`,
      `Channel: ${String(channelName).slice(0, 140)}`,
      youtubeUrl ? `YouTube URL: ${String(youtubeUrl).slice(0, 300)}` : '',
      `Exact Source Duration Seconds: ${safeDuration}`,
      heatmapContext,
      chaptersContext,
      mergedDescription ? `Real Video Description: ${mergedDescription.slice(0, 1600)}` : '',
      mergedTranscript
        ? `${hasRealTranscript || ytIntel.transcriptSnippet ? 'Real Timestamped Video Speech' : 'Notes/Context'}: ${mergedTranscript}`
        : '',
      `VIRAL DIRECTOR RULES:`,
      `1. Each clip's startSec and endSec MUST be real non-overlapping 18-45 second segments inside 0..${safeDuration}s. Align directly to the Most-Replayed peaks, Chapters, or timestamped speech above!`,
      `2. Open every clip's hook with a concrete curiosity gap, bold contrast, or specific number directly from that moment of "${String(title).slice(0, 120)}".`,
      `3. Match recommendedMusicTrackId to the clip mood: high-energy/shock -> "phonk_drive" or "trap_viral", AI/tech/explainer -> "tech_pulse", podcast/story -> "lofi_podcast", dramatic business/reveal -> "cinematic_tension", creator tips -> "upbeat_creator".`,
      `Return a JSON object with exact shape:`,
      `{"projectSummary":"2-sentence summary of the real video and why these exact viral moments were chosen","clips":[{"title":"...","hook":"...","transcript":"42-68 word punchy spoken caption/commentary matching this exact clip moment","startSec":10,"endSec":36,"viralScore":92,"hookScore":94,"pacingScore":90,"topicVelocity":91,"shareability":90,"retentionTips":["tip1","tip2","tip3"],"seoTitle":"<=72 chars high-CTR title","seoDescription":"2-3 punchy lines + CTA","hashtags":["#shorts","#tag2"],"keywords":["kw1","kw2"],"seoScore":91,"recommendedMusicTrackId":"phonk_drive"}]}`,
      `Allowed recommendedMusicTrackId values: "phonk_drive", "lofi_podcast", "cinematic_tension", "tech_pulse", "trap_viral", "upbeat_creator".`,
    ]
      .filter(Boolean)
      .join('\n');

    const { data: parsed, provider } = await runStructuredJsonWithFallback<{
      projectSummary: string;
      clips: Record<string, unknown>[];
    }>({
      systemPrompt,
      userPrompt,
      preferSarvamFirst: safeLang === 'hi',
      parse: (rawText) => {
        const obj = extractJsonObject(rawText);
        if (obj && Array.isArray(obj.clips) && obj.clips.length > 0) {
          return {
            projectSummary: String(obj.projectSummary || ''),
            clips: obj.clips as Record<string, unknown>[],
          };
        }
        return null;
      },
      fallback: () => {
        const base = buildDeterministicClipsFallback({
          title: String(title),
          channelName: String(channelName),
          descriptionSnippet: mergedDescription,
          transcriptHint: String(transcriptHint),
          durationSec: safeDuration,
          clipCount: safeClipCount,
          language: safeLang,
        });
        // Ground fallback timestamps directly onto real YouTube Most-Replayed peaks or chapters
        base.clips = base.clips.map((c, i) => {
          const peak = ytIntel.heatmapPeaks[i];
          const chap = ytIntel.chapters[i];
          if (peak) {
            return {
              ...c,
              startSec: peak.startSec,
              endSec: peak.endSec,
              viralScore: Math.max(85, Math.min(98, Math.round(80 + peak.intensity * 18))),
            };
          }
          if (chap) {
            const end = Math.min(safeDuration, chap.startSec + 28);
            return {
              ...c,
              title: `${chap.title} — ${String(title).slice(0, 44)}`.slice(0, 120),
              startSec: chap.startSec,
              endSec: Math.max(chap.startSec + 15, end),
            };
          }
          return c;
        });
        return base;
      },
    });

    const normalizedClips = parsed.clips.slice(0, safeClipCount).map((raw, idx) => {
      const peakFallback = ytIntel.heatmapPeaks[idx];
      const chapFallback = ytIntel.chapters[idx];
      const rawStart = Number(raw.startSec);
      const fallbackStart = peakFallback
        ? peakFallback.startSec
        : chapFallback
          ? chapFallback.startSec
          : idx * Math.max(25, Math.floor(safeDuration / (safeClipCount + 1)));
      const startSec = Math.max(
        0,
        Math.min(Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : fallbackStart, Math.max(0, safeDuration - 15))
      );
      const rawEnd = Number(raw.endSec);
      const fallbackEnd = peakFallback ? peakFallback.endSec : startSec + 28;
      const endSec = Math.max(
        startSec + 12,
        Math.min(
          Number.isFinite(rawEnd) && rawEnd > startSec + 8 ? rawEnd : fallbackEnd,
          Math.max(startSec + 12, Math.min(safeDuration, startSec + 58))
        )
      );
      const clipLen = endSec - startSec;
      const transcript = String(raw.transcript || raw.hook || '').trim();
      const captions = buildTimedWordCaptions(transcript, clipLen);
      const musicId = VALID_MUSIC_IDS.has(String(raw.recommendedMusicTrackId))
        ? String(raw.recommendedMusicTrackId)
        : 'tech_pulse';

      return {
        title: String(raw.title || `Viral Moment #${idx + 1}`).slice(0, 150),
        hook: String(raw.hook || '').slice(0, 300),
        transcript: transcript.slice(0, 3800),
        startSec: Math.round(startSec),
        endSec: Math.round(endSec),
        viralScore: clampScore(raw.viralScore, 88 - idx * 2),
        hookScore: clampScore(raw.hookScore, 90 - idx * 2),
        pacingScore: clampScore(raw.pacingScore, 86),
        topicVelocity: clampScore(raw.topicVelocity, 85),
        shareability: clampScore(raw.shareability, 87),
        retentionTips: Array.isArray(raw.retentionTips)
          ? raw.retentionTips.slice(0, 5).map((t) => String(t).slice(0, 220))
          : ['Open directly on the high-contrast claim within 1.5 seconds.'],
        captions,
        aspectRatio: '9:16',
        captionsEnabled: true,
        captionStyle: ['hormozi', 'beast_pop', 'karaoke', 'neon', 'clean', 'boxed'].includes(
          String(captionStyle)
        )
          ? String(captionStyle)
          : 'hormozi',
        captionPosition: 'bottom',
        layoutMode: hasLocalVideo ? 'blur_fill' : 'smart_crop',
        colorGrade: 'viral_punch',
        autoZoom: true,
        hookBanner: true,
        playbackSpeed: 1.0,
        // For real YouTube videos & uploaded footage, keep REAL original video audio active by default
        audioMode: hasYouTubeSource || hasLocalVideo ? 'original_voice' : 'ai_voiceover',
        voiceName: safeLang === 'en' ? 'Puck' : 'Kore',
        voiceStyle: 'High-energy viral Shorts narrator',
        language: safeLang,
        autoDucking: true,
        musicTrackId: musicId,
        musicVolume: hasYouTubeSource ? 0.38 : 0.44,
        voiceVolume: 0.95,
        sfxPack: 'viral_hits',
        sfxVolume: 0.72,
        focalX: 0.5,
        zoom: 1.05,
        seoTitle: String(raw.seoTitle || raw.title || '').slice(0, 100),
        seoDescription: String(raw.seoDescription || '').slice(0, 4000),
        hashtags: Array.isArray(raw.hashtags)
          ? raw.hashtags
              .slice(0, 12)
              .map((h) => {
                const cleaned = String(h).trim().replace(/^#+/, '').replace(/\s+/g, '');
                return cleaned ? `#${cleaned}` : '';
              })
              .filter(Boolean)
          : ['#shorts', '#viral'],
        keywords: Array.isArray(raw.keywords)
          ? raw.keywords.slice(0, 15).map((k) => String(k).trim().slice(0, 60)).filter(Boolean)
          : ['youtube shorts', 'viral clip'],
        seoScore: clampScore(raw.seoScore, 89),
      };
    });

    return res.json({
      projectSummary: String(parsed.projectSummary || '').slice(0, 1800),
      clips: normalizedClips,
      provider,
      realVideoIntel: {
        durationSec: safeDuration,
        chaptersCount: ytIntel.chapters.length,
        heatmapPeaksCount: ytIntel.heatmapPeaks.length,
        hasLiveTranscript: Boolean(ytIntel.transcriptSnippet),
      },
    });
  } catch (error) {
    console.error('AI extract-clips error:', error);
    return res.status(500).json({ error: 'Unable to extract clips right now. Please try again.' });
  }
});

// ============================================================================
// 6b. AI Viral Hook & Retention Script Rewriter (Studio Power Boost)
// ============================================================================

app.post('/api/ai/viral-rewrite', async (req: Request, res: Response) => {
  try {
    const title = String(req.body?.title || 'Viral Short').slice(0, 180);
    const hook = String(req.body?.hook || '').slice(0, 320);
    const transcript = String(req.body?.transcript || '').slice(0, 3000);
    const durationSec = Math.max(8, Math.min(60, Number(req.body?.durationSec) || 25));
    const language = ['en', 'hi', 'hinglish'].includes(String(req.body?.language))
      ? String(req.body?.language)
      : 'en';
    const style = ['curiosity', 'contrarian', 'story', 'fast_blueprint'].includes(
      String(req.body?.style)
    )
      ? String(req.body?.style)
      : 'curiosity';

    const styleDirective: Record<string, string> = {
      curiosity: 'Open with a razor-sharp curiosity gap that makes scrolling away impossible, then pay it off cleanly.',
      contrarian: 'Challenge common wisdom in the first 2 seconds with a bold contrarian statement backed by proof.',
      story: 'Use tight micro-storytelling (tension -> turning point -> crisp lesson) with zero filler.',
      fast_blueprint: 'Deliver a rapid-fire 3-step actionable framework with punchy short clauses for high saves.',
    };

    const langDirective =
      language === 'hi'
        ? 'Write strictly in natural viral Hindi (Devanagari).'
        : language === 'hinglish'
          ? 'Write strictly in energetic modern Indian Hinglish (Romanized Hindi + English).'
          : 'Write strictly in crisp, high-retention English.';

    const { data, provider } = await runStructuredJsonWithFallback<{
      hook: string;
      transcript: string;
      seoTitle: string;
      viralScore: number;
      hookScore: number;
      retentionTips: string[];
    }>({
      systemPrompt:
        'You are ClipPulse Viral Script Doctor. Rewrite short-form hooks and scripts for maximum 3-second retention and completion rate. Return ONLY raw JSON.',
      userPrompt: [
        `Rewrite this Short clip using style "${style}": ${styleDirective[style]}`,
        langDirective,
        `Clip Title: ${title}`,
        `Current Hook: ${hook}`,
        `Current Script: ${transcript}`,
        `Target Spoken Duration: ~${durationSec} seconds (around ${Math.round(durationSec * 2.4)} words).`,
        `Return exact JSON: {"hook":"<=140 chars scroll-stopping opening line","transcript":"punchy spoken script","seoTitle":"<=72 chars high-CTR Shorts title","viralScore":94,"hookScore":96,"retentionTips":["tip1","tip2","tip3"]}`,
      ].join('\n'),
      preferSarvamFirst: language === 'hi',
      parse: (rawText) => {
        const obj = extractJsonObject(rawText);
        if (obj && typeof obj.transcript === 'string' && obj.transcript.trim()) {
          return {
            hook: String(obj.hook || hook || title).slice(0, 300),
            transcript: String(obj.transcript).trim().slice(0, 3800),
            seoTitle: String(obj.seoTitle || title).slice(0, 100),
            viralScore: clampScore(obj.viralScore, 93),
            hookScore: clampScore(obj.hookScore, 95),
            retentionTips: Array.isArray(obj.retentionTips)
              ? obj.retentionTips.slice(0, 4).map((t) => String(t).slice(0, 220))
              : ['Trigger Boom SFX on frame 1 and Auto-Zoom cut at 3.6s.'],
          };
        }
        return null;
      },
      fallback: () => {
        const prefix =
          language === 'hinglish'
            ? style === 'contrarian'
              ? 'Sach bolun toh 99% log isko bilkul galat tarike se karte hain.'
              : 'Bhai ye ek 3-second twist dekho jo poora game badal deta hai.'
            : style === 'contrarian'
              ? 'Almost everyone gets this completely backwards — watch closely.'
              : 'Stop scrolling for 3 seconds — this detail changes everything.';
        const body = `${prefix} ${transcript || title}`.trim().slice(0, 3800);
        return {
          hook: prefix,
          transcript: body,
          seoTitle: `${title.slice(0, 58)} (Must Watch)`,
          viralScore: 93,
          hookScore: 95,
          retentionTips: [
            'Open directly on the hook banner + Boom SFX at 0.0s.',
            'Keep Hormozi/Beast Pop captions enabled for mute scrollers.',
            'End on a clean loop back to the opening hook.',
          ],
        };
      },
    });

    const captions = buildTimedWordCaptions(data.transcript, durationSec);
    return res.json({
      ...data,
      captions,
      provider,
    });
  } catch (error) {
    console.error('AI viral-rewrite error:', error);
    return res.status(500).json({ error: 'Unable to rewrite viral hook right now.' });
  }
});

// ============================================================================
// 7. Live Viral Trend Radar (Live Google News RSS + OpenRouter/Sarvam/Fallback)
// ============================================================================

async function fetchLiveNewsHeadlines(niche: string): Promise<Array<{ title: string; uri: string }>> {
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(niche + ' viral OR trending')}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(rssUrl, {
      signal: AbortSignal.timeout(6000),
      headers: { 'User-Agent': 'ClipPulse/2.0' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: Array<{ title: string; uri: string }> = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRegex.exec(xml)) !== null && items.length < 8) {
      const block = m[1];
      const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      if (titleMatch?.[1]) {
        const cleanTitle = decodeHtmlEntities(titleMatch[1].trim()).replace(/\s+-\s+[^-]+$/, '').trim();
        const uri = linkMatch?.[1]?.trim() || '';
        if (cleanTitle && uri.startsWith('http')) {
          items.push({ title: cleanTitle.slice(0, 130), uri });
        }
      }
    }
    return items;
  } catch {
    return [];
  }
}

app.post('/api/ai/trending-topics', async (req: Request, res: Response) => {
  try {
    const niche = String(req.body?.niche || 'Tech & AI').slice(0, 80);
    const platform = req.body?.platform === 'instagram_reels' ? 'Instagram Reels' : 'YouTube Shorts';

    const headlines = await fetchLiveNewsHeadlines(niche);
    const headlineContext = headlines.map((h, i) => `${i + 1}. ${h.title}`).join('\n');

    const systemPrompt =
      'You are ClipPulse Trend Intelligence. Return ONLY a raw JSON object with key "topics" containing an array of 6 breakout short-form video ideas. No markdown fences.';

    const userPrompt = [
      `Turn these live breakout stories in the "${niche}" niche into 6 viral 25-second ${platform} ideas:`,
      headlineContext || `Generate 6 current breakout topics in ${niche}.`,
      `Return JSON: {"topics":[{"topic":"<=90 chars","angle":"<=150 chars","viralVelocity":92,"competition":"Low","hookExample":"exact 2-second spoken hook","hashtags":["#shorts","#tag"],"whyNow":"1 crisp sentence"}]}`,
    ].join('\n\n');

    const fallbackTopics = () => {
      const seeds =
        headlines.length >= 4
          ? headlines.slice(0, 6).map((h) => h.title)
          : [
              `AI Agents Replacing Repetitive ${niche} Workflows`,
              `The 30-Second ${niche} Strategy Top Creators Hide`,
              `Why Everyone in ${niche} Is Switching Approaches This Month`,
              `Zero-Budget ${niche} Blueprint Breaking Algorithm Records`,
              `The Silent Mistake Costing ${niche} Beginners 90% of Reach`,
              `Next-Gen Tools Transforming ${niche} Overnight`,
            ];
      return {
        topics: seeds.map((title, idx) => ({
          topic: title.slice(0, 100),
          angle: `Fast-paced 25-second ${platform} breakdown explaining the real takeaway and action step viewers can apply today.`,
          viralVelocity: 94 - idx * 3,
          competition: idx % 3 === 0 ? 'Low' : idx % 3 === 1 ? 'Medium' : 'High',
          hookExample: `Stop scrolling — here is what nobody is telling you about ${title.slice(0, 62)}.`,
          hashtags: ['#shorts', '#viral', `#${niche.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'trending'}`, '#fyp', '#creator'],
          whyNow: `Live search velocity in ${niche} is accelerating across short-form feeds right now.`,
        })),
      };
    };

    const { data, provider } = await runStructuredJsonWithFallback<{
      topics: Record<string, unknown>[];
    }>({
      systemPrompt,
      userPrompt,
      parse: (raw) => {
        const obj = extractJsonObject(raw);
        if (obj && Array.isArray(obj.topics) && obj.topics.length > 0) {
          return { topics: obj.topics as Record<string, unknown>[] };
        }
        const arr = extractJsonArray(raw);
        if (arr.length > 0) return { topics: arr };
        return null;
      },
      fallback: fallbackTopics,
    });

    const topics = data.topics.slice(0, 6).map((item, index) => ({
      id: `trend_${Date.now()}_${index}`,
      topic: String(item.topic || `Breakout ${niche} Story`).slice(0, 110),
      angle: String(item.angle || '').slice(0, 200),
      viralVelocity: clampScore(item.viralVelocity, 88),
      competition: ['Low', 'Medium', 'High'].includes(String(item.competition))
        ? (String(item.competition) as 'Low' | 'Medium' | 'High')
        : 'Medium',
      hookExample: String(item.hookExample || '').slice(0, 220),
      hashtags: Array.isArray(item.hashtags)
        ? item.hashtags
            .slice(0, 6)
            .map((h) => {
              const c = String(h).trim().replace(/^#+/, '').replace(/\s+/g, '');
              return c ? `#${c}` : '';
            })
            .filter(Boolean)
        : ['#shorts'],
      whyNow: String(item.whyNow || '').slice(0, 240),
    }));

    return res.json({
      topics,
      sources: headlines.slice(0, 6),
      provider,
    });
  } catch (error) {
    console.error('AI trending-topics error:', error);
    return res.status(500).json({ error: 'Unable to load trending topics right now.' });
  }
});

// ============================================================================
// 8. Generate a Complete Viral Short Directly From a Trending Topic
// ============================================================================

app.post('/api/ai/script-from-trend', async (req: Request, res: Response) => {
  try {
    const { topic = '', angle = '', hookExample = '', niche = 'Tech & AI', language = 'en' } = req.body || {};
    if (!topic) {
      return res.status(400).json({ error: 'Topic is required.' });
    }
    const safeLang = ['en', 'hi', 'hinglish'].includes(String(language)) ? String(language) : 'en';

    const systemPrompt =
      'You are ClipPulse Script Studio. Return ONLY raw JSON with no markdown fences.';
    const userPrompt = `Create a ready-to-edit 24-second viral YouTube Short blueprint about:
Topic: ${String(topic).slice(0, 150)}
Angle: ${String(angle).slice(0, 220)}
Hook Seed: ${String(hookExample).slice(0, 220)}
Niche: ${String(niche).slice(0, 80)}
Language: ${safeLang}

Return JSON with keys: title, hook, transcript (50-65 spoken words), durationSec (20-30), viralScore, hookScore, pacingScore, topicVelocity, shareability, retentionTips (3 items), seoTitle (<=72 chars), seoDescription, hashtags (7 items with #), keywords (10 items), seoScore, recommendedMusicTrackId ("phonk_drive"|"lofi_podcast"|"cinematic_tension"|"tech_pulse"|"trap_viral"|"upbeat_creator").`;

    const { data: raw, provider } = await runStructuredJsonWithFallback<Record<string, unknown>>({
      systemPrompt,
      userPrompt,
      preferSarvamFirst: safeLang === 'hi',
      parse: (txt) => extractJsonObject(txt),
      fallback: () => {
        const cleanTopic = String(topic).slice(0, 90);
        const hook =
          String(hookExample).trim() ||
          `Stop scrolling — ${cleanTopic} just changed the game for everyone in ${niche}.`;
        const script = `${hook} Here is what most people are missing right now. Instead of chasing outdated playbooks, top creators are turning ${cleanTopic} into rapid 25-second breakdowns with punchy captions, crisp sound effects, and tight pacing. Save this framework and test it on your very next upload today.`;
        return {
          title: cleanTopic,
          hook,
          transcript: script,
          durationSec: 24,
          viralScore: 91,
          hookScore: 93,
          pacingScore: 89,
          topicVelocity: 94,
          shareability: 90,
          retentionTips: [
            'Keep Hook Banner on for the first 3.5 seconds with Boom SFX.',
            'Enable Auto-Zoom + Viral Hits SFX pack for sharp pattern interrupts.',
            'Publish during peak evening hours with 5 focused niche hashtags.',
          ],
          seoTitle: `${cleanTopic.slice(0, 60)} Explained!`,
          seoDescription: `${hook}\n\nFull breakdown of ${cleanTopic}. Follow for daily ${niche} Shorts.`,
          hashtags: ['#shorts', '#viral', '#trending', '#youtubeshorts', '#creator'],
          keywords: [cleanTopic.toLowerCase(), String(niche).toLowerCase(), 'youtube shorts', 'viral short'],
          seoScore: 91,
          recommendedMusicTrackId: 'tech_pulse',
        };
      },
    });

    const durationSec = Math.max(15, Math.min(Number(raw.durationSec) || 24, 45));
    const transcript = String(raw.transcript || '').trim();
    const musicId = VALID_MUSIC_IDS.has(String(raw.recommendedMusicTrackId))
      ? String(raw.recommendedMusicTrackId)
      : 'tech_pulse';

    return res.json({
      title: String(raw.title || topic).slice(0, 150),
      hook: String(raw.hook || hookExample).slice(0, 300),
      transcript: transcript.slice(0, 3800),
      startSec: 0,
      endSec: Math.round(durationSec),
      viralScore: clampScore(raw.viralScore, 90),
      hookScore: clampScore(raw.hookScore, 92),
      pacingScore: clampScore(raw.pacingScore, 88),
      topicVelocity: clampScore(raw.topicVelocity, 93),
      shareability: clampScore(raw.shareability, 89),
      retentionTips: Array.isArray(raw.retentionTips)
        ? raw.retentionTips.slice(0, 5).map((t: unknown) => String(t).slice(0, 220))
        : [],
      captions: buildTimedWordCaptions(transcript, durationSec),
      aspectRatio: '9:16',
      captionStyle: 'hormozi',
      captionPosition: 'bottom',
      layoutMode: 'smart_crop',
      colorGrade: 'viral_punch',
      autoZoom: true,
      hookBanner: true,
      playbackSpeed: 1.05,
      audioMode: 'ai_voiceover',
      voiceName: safeLang === 'en' ? 'Puck' : 'Kore',
      voiceStyle: 'High-energy viral Shorts narrator',
      language: safeLang,
      autoDucking: true,
      musicTrackId: musicId,
      musicVolume: 0.28,
      voiceVolume: 0.95,
      sfxPack: 'viral_hits',
      sfxVolume: 0.65,
      focalX: 0.5,
      zoom: 1.05,
      seoTitle: String(raw.seoTitle || topic).slice(0, 100),
      seoDescription: String(raw.seoDescription || '').slice(0, 4000),
      hashtags: Array.isArray(raw.hashtags)
        ? raw.hashtags
            .slice(0, 12)
            .map((h: unknown) => {
              const c = String(h).trim().replace(/^#+/, '').replace(/\s+/g, '');
              return c ? `#${c}` : '';
            })
            .filter(Boolean)
        : ['#shorts', '#trending'],
      keywords: Array.isArray(raw.keywords)
        ? raw.keywords.slice(0, 15).map((k: unknown) => String(k).trim().slice(0, 60)).filter(Boolean)
        : [],
      seoScore: clampScore(raw.seoScore, 90),
      provider,
    });
  } catch (error) {
    console.error('AI script-from-trend error:', error);
    return res.status(500).json({ error: 'Unable to build Short from trend right now.' });
  }
});

// ============================================================================
// 9. Viral SEO Optimizer (OpenRouter -> Sarvam -> Built-In SEO Engine)
// ============================================================================

app.post('/api/ai/optimize-seo', async (req: Request, res: Response) => {
  try {
    const { clipTitle = '', hook = '', transcript = '', platform = 'youtube_shorts' } = req.body || {};
    const systemPrompt =
      'You are an elite YouTube Shorts & Reels SEO strategist. Return ONLY valid raw JSON with no markdown fences.';
    const userPrompt = `Optimize discoverability and CTR for this vertical clip:
Platform: ${platform === 'instagram_reels' ? 'Instagram Reels' : 'YouTube Shorts'}
Working Title: ${String(clipTitle).slice(0, 160)}
Hook: ${String(hook).slice(0, 300)}
Transcript: ${String(transcript).slice(0, 2200)}

Return JSON: {"titleVariants":["v1 <=70 chars","v2 <=70 chars","v3 <=70 chars"],"seoTitle":"best <=70 chars","seoDescription":"2-3 punchy lines + CTA","hashtags":["#shorts","#tag2"],"keywords":["kw1","kw2"],"seoScore":93,"breakdown":{"titleCtr":94,"tagVolume":91,"hookAlignment":95}}`;

    const { data: parsed, provider } = await runStructuredJsonWithFallback<Record<string, unknown>>({
      systemPrompt,
      userPrompt,
      parse: (txt) => extractJsonObject(txt),
      fallback: () => {
        const core = String(clipTitle || hook || 'Viral Breakdown').slice(0, 56).trim();
        const words = `${clipTitle} ${hook} ${transcript}`
          .replace(/[^\p{L}\p{N}\s]/gu, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 4);
        const uniq = Array.from(new Set(words.map((w) => w.toLowerCase()))).slice(0, 10);
        const v1 = `${core} (Watch Till The End!)`.slice(0, 72);
        const v2 = `Why Nobody Talks About ${core}`.slice(0, 72);
        const v3 = `The Truth Behind ${core} in 30 Seconds`.slice(0, 72);
        return {
          titleVariants: [v1, v2, v3],
          seoTitle: v1,
          seoDescription: `${String(hook || core)}\n\nFull breakdown inside this Short. Drop a comment with your thoughts and subscribe for daily high-retention clips!`,
          hashtags: ['#shorts', '#viral', '#youtubeshorts', '#trending', ...uniq.slice(0, 5).map((w) => `#${w}`)],
          keywords: ['youtube shorts', 'viral shorts', ...uniq],
          seoScore: 92,
          breakdown: { titleCtr: 93, tagVolume: 90, hookAlignment: 94 },
        };
      },
    });

    const br = (parsed.breakdown as Record<string, unknown>) || {};
    return res.json({
      titleVariants: Array.isArray(parsed.titleVariants)
        ? parsed.titleVariants.slice(0, 3).map((t: unknown) => String(t).slice(0, 100))
        : [String(parsed.seoTitle || clipTitle).slice(0, 100)],
      seoTitle: String(parsed.seoTitle || clipTitle).slice(0, 100),
      seoDescription: String(parsed.seoDescription || '').slice(0, 4500),
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags
            .slice(0, 15)
            .map((h: unknown) => {
              const c = String(h).trim().replace(/^#+/, '').replace(/\s+/g, '');
              return c ? `#${c}` : '';
            })
            .filter(Boolean)
        : [],
      keywords: Array.isArray(parsed.keywords)
        ? parsed.keywords.slice(0, 18).map((k: unknown) => String(k).trim().slice(0, 60)).filter(Boolean)
        : [],
      seoScore: clampScore(parsed.seoScore, 91),
      breakdown: {
        titleCtr: clampScore(br.titleCtr, 91),
        tagVolume: clampScore(br.tagVolume, 89),
        hookAlignment: clampScore(br.hookAlignment, 93),
      },
      provider,
    });
  } catch (error) {
    console.error('AI optimize-seo error:', error);
    return res.status(500).json({ error: 'Failed to optimize SEO metadata.' });
  }
});

// ============================================================================
// 10. Real YouTube Channel OAuth 2.0 Integration (Popup Flow for iframe)
// ============================================================================

app.get('/api/oauth/youtube/status', (req: Request, res: Response) => {
  const configured = Boolean(
    process.env.YOUTUBE_CLIENT_ID?.trim() && process.env.YOUTUBE_CLIENT_SECRET?.trim()
  );
  const redirectUri = `${getAppBaseUrl(req)}/api/oauth/youtube/callback`;
  const sessionId = getSessionIdFromReq(req);
  const session = sessionId ? youtubeSessions.get(sessionId) : undefined;

  if (session && session.expiresAt > Date.now()) {
    return res.json({
      configured,
      connected: true,
      channel: session.channel,
      redirectUri,
    });
  }

  return res.json({
    configured,
    connected: false,
    channel: null,
    redirectUri,
  });
});

app.get('/api/oauth/youtube/url', (req: Request, res: Response) => {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const redirectUri = `${getAppBaseUrl(req)}/api/oauth/youtube/callback`;

  if (!clientId || !clientSecret) {
    return res.status(400).json({
      error: 'YouTube OAuth credentials are not configured yet.',
      redirectUri,
    });
  }

  const now = Date.now();
  for (const [k, v] of pendingOAuthStates.entries()) {
    if (v.expiresAt <= now) pendingOAuthStates.delete(k);
  }

  const state = crypto.randomBytes(24).toString('hex');
  pendingOAuthStates.set(state, { expiresAt: now + 10 * 60 * 1000, redirectUri });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'select_account consent',
    state,
    scope: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.upload',
    ].join(' '),
  });

  return res.json({
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    redirectUri,
  });
});

const handleYouTubeOAuthCallback = async (req: Request, res: Response) => {
  try {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    if (oauthError) {
      const friendly =
        oauthError === 'access_denied'
          ? 'Google blocked access. In Google Cloud Console -> Google Auth Platform -> Audience, add your Gmail under Test users (or publish the app) and retry.'
          : `Google sign-in returned: ${oauthError}`;
      return res.status(400).send(renderOAuthPopupHtml(false, friendly));
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const pending = state ? pendingOAuthStates.get(state) : undefined;
    if (state) pendingOAuthStates.delete(state);

    if (!code || !pending || pending.expiresAt <= Date.now()) {
      return res
        .status(400)
        .send(renderOAuthPopupHtml(false, 'OAuth session expired. Please click Connect YouTube Channel again.'));
    }

    const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
    const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
    const redirectUri = pending.redirectUri || `${getAppBaseUrl(req)}/api/oauth/youtube/callback`;

    if (!clientId || !clientSecret) {
      return res.status(500).send(renderOAuthPopupHtml(false, 'OAuth credentials missing on server.'));
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };

    if (!tokenRes.ok || !tokenData.access_token) {
      return res
        .status(400)
        .send(renderOAuthPopupHtml(false, tokenData.error_description || 'Token exchange failed.'));
    }

    const channelRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    const channelJson = (await channelRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
        };
        statistics?: {
          subscriberCount?: string;
          viewCount?: string;
          videoCount?: string;
        };
      }>;
    };

    const item = channelJson.items?.[0];
    const channel = {
      id: item?.id || 'connected_channel',
      title: item?.snippet?.title || 'Connected YouTube Channel',
      customUrl: item?.snippet?.customUrl,
      thumbnailUrl: item?.snippet?.thumbnails?.medium?.url || item?.snippet?.thumbnails?.default?.url,
      subscriberCount: item?.statistics?.subscriberCount || '0',
      viewCount: item?.statistics?.viewCount || '0',
      videoCount: item?.statistics?.videoCount || '0',
    };

    const sessionId = crypto.randomBytes(32).toString('hex');
    youtubeSessions.set(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Date.now() + ((tokenData.expires_in || 3600) - 60) * 1000,
      channel,
    });

    setSecureCookie(res, 'cp_yt_sid', sessionId, 24 * 60 * 60 * 1000);

    return res.send(
      renderOAuthPopupHtml(true, 'YouTube channel connected successfully.', sessionId)
    );
  } catch (error) {
    console.error('YouTube OAuth callback error:', error);
    return res.status(500).send(renderOAuthPopupHtml(false, 'Unexpected OAuth callback error.'));
  }
};

app.get(['/api/oauth/youtube/callback', '/api/oauth/youtube/callback/'], handleYouTubeOAuthCallback);

app.post('/api/oauth/youtube/disconnect', (req: Request, res: Response) => {
  if (!verifyMutationCsrf(req)) {
    return res.status(403).json({ error: 'Forbidden request origin.' });
  }
  const sessionId = getSessionIdFromReq(req);
  if (sessionId) {
    youtubeSessions.delete(sessionId);
  }
  res.clearCookie('cp_yt_sid', { path: '/' });
  return res.json({ disconnected: true });
});

// ============================================================================
// 11. Real YouTube Data API v3 Resumable Upload + Native Scheduled Publishing
// Supports immediate publish OR future `publishAt` native YouTube scheduling!
// ============================================================================

app.post('/api/youtube/publish', upload.single('video'), async (req: Request, res: Response) => {
  try {
    if (!verifyMutationCsrf(req)) {
      return res.status(403).json({ error: 'Forbidden request origin.' });
    }
    const sessionId = getSessionIdFromReq(req);
    const session = sessionId ? youtubeSessions.get(sessionId) : undefined;
    if (!session || session.expiresAt <= Date.now()) {
      return res.status(401).json({
        error: 'Connect your YouTube channel first before publishing or scheduling to YouTube.',
      });
    }

    const file = req.file;
    if (!file || !file.buffer?.length) {
      return res.status(400).json({ error: 'Rendered HD video file is required to publish.' });
    }

    const title = String(req.body?.title || 'ClipPulse AI Short').slice(0, 100);
    const description = String(req.body?.description || '').slice(0, 5000);
    const requestedPrivacy = ['public', 'unlisted', 'private'].includes(String(req.body?.privacyStatus))
      ? String(req.body.privacyStatus)
      : 'private';

    // Optional ISO 8601 future timestamp for native YouTube scheduled publishing
    let validPublishAt: string | undefined;
    if (typeof req.body?.publishAt === 'string' && req.body.publishAt.trim()) {
      const parsedDate = new Date(req.body.publishAt.trim());
      if (Number.isFinite(parsedDate.getTime()) && parsedDate.getTime() > Date.now() + 2 * 60 * 1000) {
        validPublishAt = parsedDate.toISOString();
      }
    }

    let tags: string[] = [];
    if (typeof req.body?.tags === 'string') {
      try {
        const parsedTags = JSON.parse(req.body.tags);
        if (Array.isArray(parsedTags)) {
          tags = parsedTags.slice(0, 20).map((t) => String(t).replace(/^#/, '').slice(0, 40));
        }
      } catch {
        tags = req.body.tags.split(',').map((s: string) => s.trim()).filter(Boolean).slice(0, 20);
      }
    }

    // YouTube API rule: when `publishAt` is specified, `privacyStatus` MUST be "private"
    const statusBody: Record<string, unknown> = {
      privacyStatus: validPublishAt ? 'private' : requestedPrivacy,
      selfDeclaredMadeForKids: false,
    };
    if (validPublishAt) {
      statusBody.publishAt = validPublishAt;
    }

    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(file.buffer.length),
          'X-Upload-Content-Type': file.mimetype || 'video/webm',
        },
        body: JSON.stringify({
          snippet: {
            title,
            description,
            tags,
            categoryId: '22',
          },
          status: statusBody,
        }),
      }
    );

    if (!initRes.ok) {
      const errBody = await initRes.text();
      console.error('YouTube upload init failed:', errBody);
      return res.status(initRes.status).json({
        error: 'YouTube rejected upload initialization. Verify YouTube Data API v3 is enabled in your Cloud project.',
      });
    }

    const uploadUrl = initRes.headers.get('location');
    if (!uploadUrl) {
      return res.status(502).json({ error: 'YouTube did not return a resumable upload location.' });
    }

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.mimetype || 'video/webm',
        'Content-Length': String(file.buffer.length),
      },
      body: new Uint8Array(file.buffer),
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      console.error('YouTube upload bytes failed:', errText);
      return res.status(putRes.status).json({ error: 'Failed while transferring video bytes to YouTube.' });
    }

    const uploaded = (await putRes.json()) as { id?: string };
    const videoId = uploaded.id || '';
    return res.json({
      youtubeVideoId: videoId,
      youtubeUrl: videoId ? `https://youtube.com/shorts/${videoId}` : '',
      status: validPublishAt ? 'scheduled' : 'published',
      scheduledFor: validPublishAt,
    });
  } catch (error) {
    console.error('YouTube publish error:', error);
    return res.status(500).json({ error: 'Unexpected error while publishing Short to YouTube.' });
  }
});

// ============================================================================
// Helper utilities
// ============================================================================

function clampScore(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function buildTimedWordCaptions(transcript: string, totalDurationSec: number) {
  const words = transcript
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 220);

  if (words.length === 0) return [];
  const duration = Math.max(8, totalDurationSec);
  const weights = words.map(
    (w) => Math.max(2, w.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '').length) + (/[.!?।]$/.test(w) ? 3 : 0)
  );
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = 0.25;
  const usable = Math.max(6, duration - 0.5);
  return words.map((word, idx) => {
    const slice = (weights[idx] / totalWeight) * usable;
    const start = Number(cursor.toFixed(2));
    const end = Number((cursor + slice).toFixed(2));
    cursor += slice;
    const cleaned = word.replace(/[^a-zA-Z0-9%$\u0900-\u097F]/g, '');
    const emphasis =
      cleaned.length >= 6 ||
      /\d/.test(cleaned) ||
      /[!?]$/.test(word) ||
      idx === 0 ||
      idx % 5 === 0;
    return { word, start, end, emphasis };
  });
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  try {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(text.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) return sliced;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function extractJsonArray(text: string): Record<string, unknown>[] {
  try {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const direct = JSON.parse(cleaned);
    if (Array.isArray(direct)) return direct;
  } catch {
    const match = text.match(/\[[\s\S]*\]/);
    if (match) {
      try {
        const arr = JSON.parse(match[0]);
        if (Array.isArray(arr)) return arr;
      } catch {
        return [];
      }
    }
  }
  return [];
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderOAuthPopupHtml(success: boolean, message: string, sessionToken?: string): string {
  const safeMsg = escapeHtml(message);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>ClipPulse YouTube Connection</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #090B0F; color: #F8FAFC; display: grid; place-items: center; height: 100vh; margin: 0; }
      .card { background: #11141B; border: 1px solid #222733; border-radius: 12px; padding: 24px 28px; max-width: 400px; text-align: center; }
      h2 { margin: 0 0 8px; font-size: 18px; }
      p { margin: 0; color: #94A3B8; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>${success ? 'Channel Connected' : 'Connection Interrupted'}</h2>
      <p>${safeMsg}</p>
    </div>
    <script>
      if (window.opener) {
        window.opener.postMessage({
          type: '${success ? 'YOUTUBE_OAUTH_SUCCESS' : 'YOUTUBE_OAUTH_ERROR'}',
          message: ${JSON.stringify(message)},
          sessionToken: ${JSON.stringify(sessionToken || null)}
        }, '*');
        setTimeout(() => window.close(), ${success ? 600 : 2200});
      } else {
        setTimeout(() => { window.location.href = '/'; }, 1400);
      }
    </script>
  </body>
</html>`;
}

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClipPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
