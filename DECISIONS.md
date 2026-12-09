# Decisions

One line each: the choice and why.

- 2026-12-09 · Branch `overnight` was created from `origin/main` (the default branch), as instructed, rather than the session's auto-created `claude/...` branch.
- 2026-12-09 · Scaffolded with the current `create-vite` react-ts template (Vite 8, React 19, TypeScript 7, oxlint) into a scratch folder and copied the config in, because the repo was not empty; dropped the template's demo assets and wrote a minimal app shell instead.
- 2026-12-09 · Vitest is configured inside `vite.config.ts` (`test` block, node environment, `src/**/*.test.ts(x)` and `tests/**/*.test.ts`) to keep a single config file.
- 2026-12-09 · Fonts: Inter (400/500/600) for UI and JetBrains Mono (400/600) for numbers, self-hosted via `@fontsource`, so the build makes no font CDN requests.
- 2026-12-09 · Added `tsx` as a dev dependency so later TypeScript scripts (`scripts/make-synthetic.ts`, `scripts/screenshot.ts`) can run with `npx tsx`.
- 2026-12-09 · Raw PhysioNet downloads in `data/physionet/` are gitignored and reproducible with `scripts/fetch-physionet.sh`; task 6 will commit compact derived fixtures instead of ~2 MB per record of raw signal.
- 2026-12-09 · PhysioNet file URLs redirect (HTTP 302) to `physionet-open.s3.amazonaws.com`, so the fetch script uses `curl -L` and fails on empty files.
- 2026-12-09 · Kept `screenshots/preflight.png` in git as task 0 evidence (21 kB); task 9 will write its screenshots to the same folder.
