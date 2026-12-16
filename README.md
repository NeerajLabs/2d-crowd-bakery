# 🥐 2D Crowd Bakery

An empty 2D bakery that visitors stock. Visitors answer a trivia/math question, then submit one item. Requests land in `/admin`.

- Run: `ADMIN_PASSWORD=secret npm start` → http://localhost:3000 (admin: `/admin`)
- Stack: Node (no deps), JSON file storage (`DATA_DIR`), cookie `uid` remembers a visitor's past requests.
- CI: `.github/workflows/ci.yml` runs on every commit.
- Deploy: Railway (set `ADMIN_PASSWORD`, mount a volume and set `DATA_DIR`).

## Runbook
- **Add items:** check `/admin`, branch `feat/...`, add art, PR, merge, mark "Added".
- **Rollback:** `git revert <sha>` then `git push`.
