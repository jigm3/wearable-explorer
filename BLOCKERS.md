# Blockers

Anything blocked, what I did instead, and what the user needs to do.

_None so far._

Notes (not blockers):
- 2026-12-09 · First PhysioNet download produced three 0-byte files because `curl` did not follow the 302 redirect to the S3 mirror. Fixed on the second attempt with `-L`; no action needed.
- 2026-12-09 · The project's `.claude/settings.json` denies `rm -rf`, so scratch folders are left in place instead of being deleted (they live outside the repo).
