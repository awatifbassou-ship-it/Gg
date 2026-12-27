# Social tourism platform

## V6 hardening stage
- Chat attachments now validate MIME type and size (50 MB maximum) before upload, use MIME-derived file extensions, and clean up an uploaded object when message insertion fails.
- Typing indicator send failures are logged and subscription loss clears the visible typing state.
- Reels show a recoverable error state when video playback fails.
- `npm run check` runs typecheck, lint, and production build in sequence.
- Migration `010_chat_attachment_limits` synchronizes server-side chat bucket limits with the client (50 MB and the listed MIME types).

**V6 status: source changes only; runtime and database verification remain outstanding.**

React, TypeScript, Vite, Tailwind CSS and Supabase.

**Status: not verified.** Do not open to the public until the checks and tests below pass.

## V7(1) refinement stage
See `MIGRATIONS.md` for the database setup order.

## Run locally
1. Copy `.env.example` to `.env` and fill in your project URL and anon key.
2. `npm ci`, then `npm run dev`.

## Configure Supabase
1. Use a staging project first, and back up any project that has data.
2. Run `supabase/tests/media_audit.sql` (read-only) on an existing database.
3. Apply the files in `supabase/migrations` in filename order, only those not yet applied. Migrations 005 onwards are not safe to run twice. The Home feed needs migration 011, so deploy them together. Apply migration 010 after 009; it enforces the chat attachment MIME and size limits on an existing bucket.
4. Authentication > URL Configuration: set the Site URL and allow `<your-origin>/reset-password`.
5. Authentication > Email: choose confirmation settings and configure SMTP.
6. Realtime: `messages` and `notifications` must be in the `supabase_realtime` publication (migration 003 adds them). Typing uses private channels (migration 009).

## Check and deploy
`npm run check`, then host `dist/` with every path rewritten to `index.html`. Set both environment variables at build time. Deploy the frontend together with its migrations.

## Test with three accounts (A private, B approved follower, C stranger)
- Sign up, confirm email, sign in and out, reset password.
- B requests to follow A; A accepts. Also test decline and cancel.
- A publishes a text post, album, video and reel. B likes, comments, replies, saves, reposts and shares; refresh to confirm each persisted.
- A sees notifications live; each one opens the right item.
- A and B chat with text, image, video and PDF: check typing, sent, delivered, read and unread counts.
- C cannot see A's content, details, media links or chat. Repeat with `supabase/tests/privacy_check.sql`.
- A blocks B: recheck search, profile, comments, messages, typing and notifications from both sides.

## Known limitations
- Avatars are public; follower lists and accessibility entries are visible to signed-in users.
- Signed links work until they expire (15 minutes).
- Replaced images and interrupted uploads can leave unused files.
- Lists are capped and most are not paginated.
- Profile reposts show the latest 24 of each kind.
- No screens for stories.
- View counts are one per account, so multiple accounts can inflate them.
