# Supabase setup for Memorii

The app stays usable locally if Supabase is missing or unavailable. Cloud features are activated only when both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are present. The browser key is the public anon/publishable key; **never use a service-role key in the app or hosting variables exposed to browser code**.

## Connect the provided project

1. In the Supabase dashboard, open **Project Settings → API** and copy the project URL and public anon/publishable key.
2. Put them in a local `.env.local` file (ignored by Git):

   ```env
   VITE_SUPABASE_URL=https://cuwonwplriamvczvqqtb.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-or-publishable-key
   ```

   For a hosted build, add the same two public values in the hosting provider's build environment. The URL is already set in this workspace's ignored `.env.local`; the public key is not available here yet.

3. Apply `supabase/migrations/202612140001_memorii_cloud.sql` once in the project's SQL Editor. It creates the owner-scoped tables, RLS policies, account migration marker, sync event log, and share-link RPCs.
4. In **Authentication → URL Configuration**, set the production Site URL and allow the local development origin and final `pages.dev` origin as redirect URLs.
5. Keep email/password enabled. Supabase's default email delivery is for testing and only sends to pre-authorized team addresses; public password recovery needs SMTP configured. Use a provider with a free tier if you want to keep the project at PHP 0, and verify its limits before relying on it.
6. Restart Vite after setting environment variables. Open **Settings → Account & sync**, create an account, and confirm the email if confirmations are enabled. On first sign-in, Memorii uploads the device library, checks the row counts, and keeps the local copy. If the account already has cloud decks but has no migration marker, migration stops rather than overwriting them.

## Security and sync behavior

- Every exposed user table has RLS; private rows are filtered by `auth.uid()`.
- Share previews are returned only through `get_shared_deck(token)`. The database stores a hash of the unguessable token and does not expose owners' email addresses.
- Local writes are queued per signed-in account. Sync starts on sign-in, local edits, reconnect, foregrounding, and Realtime events; retries use exponential backoff.
- Updates are conditional on the last known row version. A mismatch is retained as a local conflict for the user to resolve in Account & sync.
- Deletes are represented by cloud tombstones / ordered sync events. Local data is not removed when sign-out or cloud account deletion occurs.
- This browser's local workspace is bound to the first cloud account that completes migration. Export a backup and clear the site's data before using another account in the same browser profile; this prevents one account's offline library from being shown to another account.

## Current external setup limitation

This workspace has no Supabase credentials and no PostgreSQL/Supabase CLI or Docker installed, so the SQL migration and cross-device flows have **not** been applied or tested against the live project. The migration is checked into this workspace for review; do not assume the cloud is active until it has been applied and the account screen shows a successful sync.
