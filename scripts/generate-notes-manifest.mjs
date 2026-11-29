import fs from 'node:fs/promises';
import path from 'node:path';

const MODULES = ['kinematics', 'control-systems', 'processor-power', 'image-processing'];
const IGNORED = new Set(['readme.md', 'metadata.json', 'thumbs.db', '.ds_store', '.gitkeep']);

async function main() {
  const root = process.cwd();
  const files = [];

  for (const moduleKey of MODULES) {
    const dirPath = path.join(root, 'public', 'notes', moduleKey);
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const lower = entry.name.toLowerCase();
        if (lower.startsWith('.') || IGNORED.has(lower)) continue;
        const stat = await fs.stat(path.join(dirPath, entry.name)).catch(() => null);
        files.push({
          moduleKey,
          fileName: entry.name,
          sizeBytes: stat?.size,
        });
      }
    } catch {
      // Directory missing; skip
    }
  }

  const outDir = path.join(root, 'src', 'data');
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(
    path.join(outDir, 'discovered-notes.json'),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2)}\n`,
    'utf8'
  );
  console.log(`[notes-manifest] Indexed ${files.length} note file(s) across ${MODULES.length} folders.`);
}

main().catch((err) => {
  console.error('[notes-manifest] Failed:', err);
  process.exit(1);
});
