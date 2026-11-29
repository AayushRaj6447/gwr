import fs from 'node:fs/promises';
import path from 'node:path';
import bundledMetadata from '../../public/notes/metadata.json';
import discoveredManifest from '../data/discovered-notes.json';
import {
  buildNoteFileUrl,
  buildNoteId,
  formatFileNameAsTitle,
  inferDeckFormat,
  isDeckFormat,
  isImageFileName,
  isNotesModuleKey,
  NOTES_MODULES,
  shouldIgnoreRepoFile,
  type DiscoveredNoteFile,
  type NoteDeckMetadata,
  type NotesMetadataFile,
  type NotesModuleKey,
  type NotesRepoInfo,
  type ResolvedNoteDeck,
} from './notesTypes';

const CACHE_TTL_MS = 15_000;
const METADATA_REPO_PATH = 'public/notes/metadata.json';

interface CachedNotesState {
  expiresAt: number;
  decks: ResolvedNoteDeck[];
  metadata: NotesMetadataFile;
  discoverySource: 'github' | 'local' | 'manifest';
  githubError?: string;
}

let cachedState: CachedNotesState | null = null;

export function invalidateNotesCache(): void {
  cachedState = null;
}

export function getGitHubRepoConfig(): {
  owner: string;
  repo: string;
  branch: string;
  token: string;
} {
  return {
    owner: process.env.GITHUB_OWNER?.trim() || 'AayushRaj6447',
    repo: process.env.GITHUB_REPO?.trim() || 'gwr',
    branch:
      process.env.GITHUB_BRANCH?.trim() ||
      process.env.VERCEL_GIT_COMMIT_REF?.trim() ||
      'Main',
    token: process.env.GITHUB_TOKEN?.trim() || '',
  };
}

export function getNotesRepoInfo(): NotesRepoInfo {
  const { owner, repo, branch, token } = getGitHubRepoConfig();
  const folders = {} as Record<NotesModuleKey, string>;
  for (const mod of NOTES_MODULES) {
    folders[mod.key] = `https://github.com/${owner}/${repo}/tree/${branch}/${mod.folderPath}`;
  }
  return {
    owner,
    repo,
    branch,
    tokenConfigured: Boolean(token),
    folders,
  };
}

function buildGitHubHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'gateway-to-robotics-2',
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function normalizeMetadataFile(raw: unknown): NotesMetadataFile {
  const out: NotesMetadataFile = { version: 1, items: {} };
  if (!raw || typeof raw !== 'object') return out;
  const items = (raw as { items?: unknown }).items;
  if (!items || typeof items !== 'object') return out;

  for (const [id, value] of Object.entries(items as Record<string, unknown>)) {
    const parsedId = parseNoteId(id);
    if (!parsedId || !value || typeof value !== 'object') continue;
    const sanitized = sanitizeMetadataEntry(value as Record<string, unknown>);
    if (sanitized) {
      out.items[buildNoteId(parsedId.moduleKey, parsedId.fileName)] = sanitized;
    }
  }
  return out;
}

export function parseNoteId(
  id: string
): { moduleKey: NotesModuleKey; fileName: string } | null {
  const slashIdx = id.indexOf('/');
  if (slashIdx <= 0) return null;
  const moduleKey = id.slice(0, slashIdx);
  const fileName = id.slice(slashIdx + 1);
  if (!isNotesModuleKey(moduleKey)) return null;
  if (
    !fileName ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    shouldIgnoreRepoFile(fileName)
  ) {
    return null;
  }
  return { moduleKey, fileName };
}

export function sanitizeMetadataEntry(raw: Record<string, unknown>): NoteDeckMetadata | null {
  const entry: NoteDeckMetadata = {};

  if (typeof raw.title === 'string') {
    const trimmed = raw.title.trim().slice(0, 140);
    if (trimmed) entry.title = trimmed;
  }
  if (typeof raw.subtitle === 'string') {
    const trimmed = raw.subtitle.trim().slice(0, 220);
    if (trimmed) entry.subtitle = trimmed;
  }
  if (isDeckFormat(raw.format)) {
    entry.format = raw.format;
  }
  if (typeof raw.slidesCount === 'number' && Number.isFinite(raw.slidesCount)) {
    const n = Math.floor(raw.slidesCount);
    if (n > 0 && n <= 5000) entry.slidesCount = n;
  }
  if (typeof raw.hidden === 'boolean') {
    entry.hidden = raw.hidden;
  }
  if (typeof raw.order === 'number' && Number.isFinite(raw.order)) {
    entry.order = Math.max(-9999, Math.min(9999, Math.floor(raw.order)));
  }
  if (typeof raw.previewImageUrl === 'string') {
    const url = raw.previewImageUrl.trim().slice(0, 500);
    if (url && (url.startsWith('/') || url.startsWith('https://'))) {
      entry.previewImageUrl = url;
    }
  }
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) {
    entry.updatedAt = raw.updatedAt.trim().slice(0, 64);
  }

  return Object.keys(entry).length > 0 ? entry : null;
}

interface GitHubContentItem {
  name?: string;
  type?: string;
  size?: number;
}

async function fetchGitHubModuleFiles(
  moduleKey: NotesModuleKey
): Promise<{ files: DiscoveredNoteFile[]; ok: boolean; error?: string }> {
  const { owner, repo, branch, token } = getGitHubRepoConfig();
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/public/notes/${moduleKey}?ref=${encodeURIComponent(branch)}`;

  try {
    const res = await fetch(url, {
      headers: buildGitHubHeaders(token),
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });

    if (res.status === 404) {
      const errBody = await res.text().catch(() => '');
      if (errBody.includes('No commit found for the ref')) {
        return {
          files: [],
          ok: false,
          error: `Branch "${branch}" not found on ${owner}/${repo}. Set GITHUB_BRANCH to your default branch.`,
        };
      }
      return { files: [], ok: true };
    }
    if (!res.ok) {
      return { files: [], ok: false, error: `GitHub API returned ${res.status}` };
    }

    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) {
      return { files: [], ok: false, error: 'Unexpected GitHub directory response' };
    }

    const files: DiscoveredNoteFile[] = [];
    for (const item of data as GitHubContentItem[]) {
      if (item.type !== 'file' || typeof item.name !== 'string') continue;
      if (shouldIgnoreRepoFile(item.name)) continue;
      files.push({
        moduleKey,
        fileName: item.name,
        sizeBytes: typeof item.size === 'number' ? item.size : undefined,
      });
    }
    return { files, ok: true };
  } catch (err) {
    return {
      files: [],
      ok: false,
      error: err instanceof Error ? err.message : 'GitHub fetch failed',
    };
  }
}

async function fetchGitHubMetadata(): Promise<{
  metadata: NotesMetadataFile | null;
  sha?: string;
  error?: string;
}> {
  const { owner, repo, branch, token } = getGitHubRepoConfig();
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${METADATA_REPO_PATH}?ref=${encodeURIComponent(branch)}`;

  try {
    const res = await fetch(url, {
      headers: buildGitHubHeaders(token),
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });

    if (res.status === 404) {
      return { metadata: { version: 1, items: {} } };
    }
    if (!res.ok) {
      return { metadata: null, error: `GitHub metadata fetch returned ${res.status}` };
    }

    const body = (await res.json()) as { content?: string; encoding?: string; sha?: string };
    if (typeof body.content !== 'string') {
      return { metadata: null, error: 'Missing metadata content from GitHub' };
    }
    const decoded = Buffer.from(body.content.replace(/\n/g, ''), 'base64').toString('utf8');
    const parsed = JSON.parse(decoded) as unknown;
    return { metadata: normalizeMetadataFile(parsed), sha: body.sha };
  } catch (err) {
    return {
      metadata: null,
      error: err instanceof Error ? err.message : 'GitHub metadata fetch failed',
    };
  }
}

async function readLocalModuleFiles(moduleKey: NotesModuleKey): Promise<DiscoveredNoteFile[]> {
  const dirPath = path.join(process.cwd(), 'public', 'notes', moduleKey);
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const files: DiscoveredNoteFile[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || shouldIgnoreRepoFile(entry.name)) continue;
      const stat = await fs.stat(path.join(dirPath, entry.name)).catch(() => null);
      files.push({
        moduleKey,
        fileName: entry.name,
        sizeBytes: stat?.size,
      });
    }
    return files;
  } catch {
    return [];
  }
}

async function readLocalMetadata(): Promise<NotesMetadataFile> {
  const filePath = path.join(process.cwd(), 'public', 'notes', 'metadata.json');
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return normalizeMetadataFile(JSON.parse(raw));
  } catch {
    return normalizeMetadataFile(bundledMetadata);
  }
}

function readManifestFallbackFiles(): DiscoveredNoteFile[] {
  const files = (discoveredManifest as { files?: unknown }).files;
  if (!Array.isArray(files)) return [];
  const valid: DiscoveredNoteFile[] = [];
  for (const item of files) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as { moduleKey?: unknown; fileName?: unknown; sizeBytes?: unknown };
    if (
      isNotesModuleKey(rec.moduleKey) &&
      typeof rec.fileName === 'string' &&
      !shouldIgnoreRepoFile(rec.fileName)
    ) {
      valid.push({
        moduleKey: rec.moduleKey,
        fileName: rec.fileName,
        sizeBytes: typeof rec.sizeBytes === 'number' ? rec.sizeBytes : undefined,
      });
    }
  }
  return valid;
}

function resolveDecks(
  files: DiscoveredNoteFile[],
  metadata: NotesMetadataFile,
  source: 'github' | 'local' | 'static'
): ResolvedNoteDeck[] {
  const resolved: ResolvedNoteDeck[] = files.map((file) => {
    const id = buildNoteId(file.moduleKey, file.fileName);
    const meta = metadata.items[id];
    const fileUrl = buildNoteFileUrl(file.moduleKey, file.fileName);
    const format = meta?.format ?? inferDeckFormat(file.fileName);
    const previewImageUrl =
      meta?.previewImageUrl || (isImageFileName(file.fileName) ? fileUrl : undefined);

    return {
      id,
      moduleKey: file.moduleKey,
      fileName: file.fileName,
      title: meta?.title || formatFileNameAsTitle(file.fileName),
      subtitle: meta?.subtitle,
      format,
      fileUrl,
      slidesCount: meta?.slidesCount,
      previewImageUrl,
      hidden: meta?.hidden ?? false,
      order: typeof meta?.order === 'number' ? meta.order : 0,
      sizeBytes: file.sizeBytes,
      source,
      updatedAt: meta?.updatedAt,
    };
  });

  return resolved.sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.title.localeCompare(b.title);
  });
}

/** Loads all discovered note files combined with saved metadata overrides. */
export async function loadNotesState(options?: {
  fresh?: boolean;
}): Promise<Omit<CachedNotesState, 'expiresAt'>> {
  const now = Date.now();
  if (!options?.fresh && cachedState && cachedState.expiresAt > now) {
    return cachedState;
  }

  const { token } = getGitHubRepoConfig();
  const shouldQueryGitHub = Boolean(token) || Boolean(process.env.VERCEL);

  let discovered: DiscoveredNoteFile[] = [];
  let metadata: NotesMetadataFile | null = null;
  let discoverySource: 'github' | 'local' | 'manifest' = 'local';
  let githubError: string | undefined;

  if (shouldQueryGitHub) {
    const [moduleResults, ghMeta] = await Promise.all([
      Promise.all(NOTES_MODULES.map((m) => fetchGitHubModuleFiles(m.key))),
      fetchGitHubMetadata(),
    ]);

    const allModulesOk = moduleResults.every((r) => r.ok);
    if (allModulesOk) {
      discovered = moduleResults.flatMap((r) => r.files);
      discoverySource = 'github';
    } else {
      githubError = moduleResults.find((r) => r.error)?.error;
    }

    if (ghMeta.metadata) {
      metadata = ghMeta.metadata;
    } else if (ghMeta.error && !githubError) {
      githubError = ghMeta.error;
    }
  }

  if (discoverySource !== 'github') {
    const localLists = await Promise.all(NOTES_MODULES.map((m) => readLocalModuleFiles(m.key)));
    const localFiles = localLists.flat();
    if (localFiles.length > 0 || !process.env.VERCEL) {
      discovered = localFiles;
      discoverySource = 'local';
    } else {
      discovered = readManifestFallbackFiles();
      discoverySource = 'manifest';
    }
  }

  if (!metadata) {
    metadata = await readLocalMetadata();
  }

  const decks = resolveDecks(
    discovered,
    metadata,
    discoverySource === 'github' ? 'github' : discoverySource === 'local' ? 'local' : 'static'
  );

  const nextState: CachedNotesState = {
    expiresAt: now + CACHE_TTL_MS,
    decks,
    metadata,
    discoverySource,
    githubError,
  };
  cachedState = nextState;
  return nextState;
}

/** Persists metadata overrides to GitHub (via GITHUB_TOKEN) or local disk in dev. */
export async function saveNotesMetadata(
  rawItems: Record<string, unknown>
): Promise<{ savedTo: 'github' | 'local'; count: number; commitSha?: string }> {
  const normalized = normalizeMetadataFile({ version: 1, items: rawItems });
  const nowIso = new Date().toISOString();

  for (const key of Object.keys(normalized.items)) {
    normalized.items[key] = { ...normalized.items[key], updatedAt: nowIso };
  }

  const serialized = `${JSON.stringify(normalized, null, 2)}\n`;
  const { owner, repo, branch, token } = getGitHubRepoConfig();

  if (token) {
    const existing = await fetchGitHubMetadata();
    const putUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${METADATA_REPO_PATH}`;

    const res = await fetch(putUrl, {
      method: 'PUT',
      headers: buildGitHubHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: 'chore(notes): update notes display metadata [skip ci]',
        content: Buffer.from(serialized, 'utf8').toString('base64'),
        branch,
        ...(existing.sha ? { sha: existing.sha } : {}),
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GitHub commit failed (${res.status}): ${errText.slice(0, 200)}`);
    }

    const result = (await res.json()) as { commit?: { sha?: string } };
    invalidateNotesCache();
    return {
      savedTo: 'github',
      count: Object.keys(normalized.items).length,
      commitSha: result.commit?.sha,
    };
  }

  if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    const filePath = path.join(process.cwd(), 'public', 'notes', 'metadata.json');
    await fs.writeFile(filePath, serialized, 'utf8');
    invalidateNotesCache();
    return {
      savedTo: 'local',
      count: Object.keys(normalized.items).length,
    };
  }

  throw new Error(
    'GITHUB_TOKEN is not configured. Add GITHUB_TOKEN to Vercel environment variables to save metadata edits to GitHub.'
  );
}
