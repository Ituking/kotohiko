# Contributing

Rules for branches, pull requests, releases, and deployment in this repository.

## Branches

| Branch      | Purpose                                               | Created from | Merges into         |
| ----------- | ----------------------------------------------------- | ------------ | ------------------- |
| `main`      | Production. Every push deploys and creates a release. | —            | —                   |
| `develop`   | Integration branch. Default branch.                   | —            | `main` (release PR) |
| `feature/*` | New features, fixes, and chores.                      | `develop`    | `develop`           |
| `hotfix/*`  | Urgent fixes for production.                          | `main`       | `main`              |

- Do not push directly to `main` or `develop`. Always open a pull request.
- Delete branches after they are merged.

## Pull Requests

- Fill in the PR template.
- Use [Conventional Commits](https://www.conventionalcommits.org/) prefixes in commit messages and PR titles (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`, `ci:`).
- Merge only after the **CI** workflow (`npm run check` and `npm test`) passes.
  This is not enforced by branch protection, so check it before merging.

## Releases

A release is a pull request from `develop` into `main`.

1. Open a PR from `develop` into `main`. Title it `release: <short summary>`.
2. Add a label to choose the version bump. Without a label, the patch version goes up.

   | Label           | Example             |
   | --------------- | ------------------- |
   | (none)          | `v0.1.0` → `v0.1.1` |
   | `release:minor` | `v0.1.0` → `v0.2.0` |
   | `release:major` | `v0.1.0` → `v1.0.0` |

3. Wait for CI to pass, then merge.
4. After the merge, two workflows run on `main`:
   - **Deploy** deploys the Worker to Cloudflare Workers.
   - **Release** creates the `vX.Y.Z` tag and a GitHub Release with generated release notes.

## Hotfixes

1. Create `hotfix/<name>` from `main`.
2. Open a PR into `main`, wait for CI, and merge. This deploys and creates a patch release.
3. Open a PR from `main` into `develop` so `develop` gets the fix too.

## Manual Deploy

Run the **Deploy** workflow from the GitHub Actions tab ("Run workflow").
It always deploys `main`.

## Database

The Worker stores forwarded posts and the last seen X post ID in the D1 database `kotohiko` (binding `DB`).

- Schema changes go in `migrations/` as new numbered SQL files.
- The Deploy workflow applies them to the production database with `cf d1 migrations apply` before deploying.
  Unlike Wrangler, `cf d1 migrations apply` targets the remote database unless you pass `--local`.
- Tests apply the migrations to a local database automatically.

## Development

| Command                   | What it does                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`             | Runs the Worker locally with `cf dev`.                                                                                                                                                                              |
| `npm run check`           | Type-checks with `tsc`, lints and checks formatting with Biome, fails if code or config has comments (`scripts/check-comments.ts`), and fails if the project uses Wrangler instead of `cf` (`scripts/check-cf.ts`). |
| `npm test`                | Runs the tests with Vitest inside the Workers runtime.                                                                                                                                                              |
| `npx biome check --write` | Fixes formatting and safe lint issues.                                                                                                                                                                              |

The Worker is configured in `cloudflare.config.ts` and managed with the [`cf` CLI](https://developers.cloudflare.com/cf/).
`npm run types` writes the Worker types to `.cloudflare/types/`, which is not committed. `npm run check` regenerates them.

## Secrets

GitHub Actions secrets:

| Secret                  | Used by |
| ----------------------- | ------- |
| `CLOUDFLARE_API_TOKEN`  | Deploy  |
| `CLOUDFLARE_ACCOUNT_ID` | Deploy  |

`CLOUDFLARE_API_TOKEN` needs the "Edit Cloudflare Workers" template permissions plus **D1: Edit** (for `cf d1 migrations apply`).

GitHub Actions variables:

| Variable         | Used by | Value                                               |
| ---------------- | ------- | --------------------------------------------------- |
| `D1_DATABASE_ID` | Deploy  | The ID of the D1 database `kotohiko` (`cf d1 list`) |

Secrets the Worker reads at runtime are set with `npx wrangler secret put <NAME> --name kotohiko`, not in GitHub. `cf` cannot set a single secret yet.

| Secret               | Value                                                                   |
| -------------------- | ----------------------------------------------------------------------- |
| `X_USER_ID`          | Your numeric X user ID                                                  |
| `SOCIALDATA_API_KEY` | Your [SocialData](https://socialdata.tools/) API key                    |
| `BSKY_HANDLE`        | Your Bluesky handle, e.g. `you.bsky.social`                             |
| `BSKY_APP_PASSWORD`  | A Bluesky [app password](https://bsky.app/settings/app-passwords)       |
| `ADMIN_TOKEN`        | A long random string for the HTTP API, e.g. from `openssl rand -hex 32` |

List each new one here when you add it.
