# Notes & PPT Upload Guide

Upload your PPT, PPTX, PDF, or handwritten notes directly into the matching module folder inside `public/notes/`:

| Website Section | Upload Folder |
| --- | --- |
| 01 · Kinematics | `public/notes/kinematics/` |
| 02 · Control Systems | `public/notes/control-systems/` |
| 03 · Processor & Power Architecture | `public/notes/processor-power/` |
| 04 · Image Processing | `public/notes/image-processing/` |

## How it works
1. Open the target folder above on GitHub and click **Add file → Upload files** (up to 100 MB per file).
2. Commit directly to `main` so Vercel deploys the static file at `/notes/<section>/<filename>`.
3. Open `/admin` on the website to see all detected files, rename their display titles, edit subtitles, set slide counts, or hide/reorder decks.

> `README.md`, `metadata.json`, and hidden dotfiles (`.gitkeep`, etc.) are automatically ignored and will not show up as note decks.
