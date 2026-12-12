# Deploying ipGenz with PostgreSQL

The frontend uses Next.js in `frontend/`. The API uses NestJS and Prisma in
`backend/`. Only the API needs database credentials. The API stores connected
providers and their synchronized catalogs in PostgreSQL. Local M3U imports
remain in the current browser profile. A database migration cannot transfer
those files or resume an in-progress sync.

## Render

Use `backend` as the root. Set the build command to
`npm ci --include=dev && npm run build:render` and the start command to
`npm run start:prod`. Check `/health` after startup. Keep schema changes out
of builds. The API needs a working database at runtime.

## Supabase

For this long-running service use a direct PostgreSQL connection where IPv6
is available, or use the **Session pooler** on port 5432 for IPv4.
See [Supabase's Prisma guide](https://supabase.com/docs/guides/database/prisma).
Keep the database URL, JWT secret and encryption key in backend secrets.
Never use a `NEXT_PUBLIC_` variable for them.

Use a private schema such as `ipgenz` in the connection URL
(`?schema=ipgenz&sslmode=require`). Keep the schema outside Supabase's exposed
Data API schemas. Do not grant access to the anonymous or authenticated
browser roles. Use a dedicated backend database role. Playlist and playback
URLs can include account information. Treat them and all backups as secrets.

## Preserving a previous database

1. Confirm the source is reachable or restore its backup to an isolated
   database. Record the existing schema and migration history. Keep a
   recoverable copy and preserve the original encryption key.
2. In an **empty** target schema, run `npm run db:deploy` from `backend` with
   the migration connection selected. Run `npm run db:check` to compare that
   schema with the Prisma model. The check exits with status 2 on differences.
3. Rehearse a data-only migration with explicit column lists into the empty
   target. Preserve IDs, foreign keys, encrypted fields and timestamps.
   Exclude Prisma's migration history and Supabase system schemas. Compare
   each table's counts, owner relationships, catalog IDs and episode links.
   Test sign-in and playback with access to a permitted source.
4. Pause writes for the final snapshot. Repeat verification before changing
   Render's `DATABASE_URL`. Check API health and an authenticated catalog
   read before reopening writes. Keep the source intact for rollback.

For databases previously managed with `prisma db push`, check for schema
drift and baseline any migrations already applied before using migrations
on that database. Do not apply the initial migrations to an existing schema
blindly. Never run a reset or accept data loss during an automated build.
