export type NotesModuleKey =
  | 'kinematics'
  | 'control-systems'
  | 'processor-power'
  | 'image-processing';

export type DeckFormat = 'PPTX' | 'PPT' | 'PDF' | 'NOTES';

export interface NotesModuleDescriptor {
  key: NotesModuleKey;
  label: string;
  shortLabel: string;
  folderPath: string;
}

export const NOTES_MODULES: readonly NotesModuleDescriptor[] = [
  {
    key: 'kinematics',
    label: '01 · Kinematics',
    shortLabel: 'Kinematics',
    folderPath: 'public/notes/kinematics',
  },
  {
    key: 'control-systems',
    label: '02 · Control Systems',
    shortLabel: 'Control Systems',
    folderPath: 'public/notes/control-systems',
  },
  {
    key: 'processor-power',
    label: '03 · Processor & Power',
    shortLabel: 'Processor & Power',
    folderPath: 'public/notes/processor-power',
  },
  {
    key: 'image-processing',
    label: '04 · Image Processing',
    shortLabel: 'Image Processing',
    folderPath: 'public/notes/image-processing',
  },
] as const;

export const VALID_MODULE_KEYS: ReadonlySet<NotesModuleKey> = new Set(
  NOTES_MODULES.map((m) => m.key)
);

export const VALID_DECK_FORMATS: ReadonlySet<DeckFormat> = new Set([
  'PPTX',
  'PPT',
  'PDF',
  'NOTES',
]);

export interface NoteDeckMetadata {
  title?: string;
  subtitle?: string;
  format?: DeckFormat;
  slidesCount?: number;
  hidden?: boolean;
  order?: number;
  previewImageUrl?: string;
  updatedAt?: string;
}

export interface NotesMetadataFile {
  version: 1;
  items: Record<string, NoteDeckMetadata>;
}

export interface DiscoveredNoteFile {
  moduleKey: NotesModuleKey;
  fileName: string;
  sizeBytes?: number;
}

export interface ResolvedNoteDeck {
  id: string;
  moduleKey: NotesModuleKey;
  fileName: string;
  title: string;
  subtitle?: string;
  format: DeckFormat;
  fileUrl: string;
  slidesCount?: number;
  previewImageUrl?: string;
  hidden: boolean;
  order: number;
  sizeBytes?: number;
  source: 'github' | 'local' | 'static';
  updatedAt?: string;
}

export interface NotesRepoInfo {
  owner: string;
  repo: string;
  branch: string;
  tokenConfigured: boolean;
  folders: Record<NotesModuleKey, string>;
}

const IGNORED_FILENAMES = new Set([
  'readme.md',
  'metadata.json',
  'thumbs.db',
  '.ds_store',
  '.gitkeep',
]);

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

export function isNotesModuleKey(value: unknown): value is NotesModuleKey {
  return typeof value === 'string' && VALID_MODULE_KEYS.has(value as NotesModuleKey);
}

export function isDeckFormat(value: unknown): value is DeckFormat {
  return typeof value === 'string' && VALID_DECK_FORMATS.has(value as DeckFormat);
}

export function shouldIgnoreRepoFile(fileName: string): boolean {
  const normalized = fileName.trim().toLowerCase();
  if (!normalized || normalized.startsWith('.')) return true;
  return IGNORED_FILENAMES.has(normalized);
}

export function isImageFileName(fileName: string): boolean {
  const dotIdx = fileName.lastIndexOf('.');
  if (dotIdx < 0) return false;
  return IMAGE_EXTENSIONS.has(fileName.slice(dotIdx).toLowerCase());
}

export function inferDeckFormat(fileName: string): DeckFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.pptx')) return 'PPTX';
  if (lower.endsWith('.ppt')) return 'PPT';
  return 'NOTES';
}

/** Converts a raw filename like "lecture_01-kinematics.pdf" into "Lecture 01 Kinematics". */
export function formatFileNameAsTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const spaced = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return fileName;
  return spaced.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

export function buildNoteId(moduleKey: NotesModuleKey, fileName: string): string {
  return `${moduleKey}/${fileName}`;
}

export function buildNoteFileUrl(moduleKey: NotesModuleKey, fileName: string): string {
  return `/notes/${moduleKey}/${encodeURIComponent(fileName)}`;
}

export function isPreviewableDeck(deck: {
  format: DeckFormat;
  fileUrl?: string;
  previewImageUrl?: string;
}): boolean {
  if (deck.previewImageUrl) return true;
  if (!deck.fileUrl) return false;
  if (deck.format === 'PDF') return true;
  const cleanUrl = deck.fileUrl.split('?')[0].toLowerCase();
  return cleanUrl.endsWith('.pdf') || isImageFileName(cleanUrl);
}

export function formatBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
