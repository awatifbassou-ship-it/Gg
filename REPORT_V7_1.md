# V7(1) refinement report

**Status: not release-ready.** The project's own checks could not run, and nothing was tested against a real Supabase project.

## Findings in the supplied V7
| Finding | Effect |
|---|---|
| Activity read `actor`, but the query returned `profiles` | Loaded notifications had no name or avatar and linked back to /activity |
| Reposts were visible regardless of the reposter's privacy | Strangers could see a private account's reposts |
| The manual "load more" button was on **Home**, not Reels (Reels already auto-loaded) | Home stopped after 10 items until tapped |
| Every loaded reel kept a video element mounted | Memory and network grew with scrolling |
| A media link that could not be signed raised no error | Blank reel with no retry |
| Follow requests were hidden while notifications loaded or failed | Requests could not be answered |
| Chat marked messages read in a background tab | Wrong read receipts |
| Chat fetched oldest-first with no explicit limit | Very long chats could lose the newest messages (depends on the API row limit) |
| Attachment upload used `crypto.randomUUID` | Fails on plain-HTTP origins, e.g. a phone on a local network |

## Changes
- **Home:** automatic infinite scroll, one request at a time, server cursor, no retry loop, video preview for reposted reels.
- **Reels:** at most 5 videos mounted, next video preloaded, autoplay once the signed link arrives, muted fallback if sound is blocked, error overlay for unsignable media, like/save state fetched per new reel only, invalid links show "unavailable", retry button reachable under scroll snapping.
- **Notifications:** links fixed, badge refreshes right after reading, resync on reconnect and on return to the tab, follow requests always shown and refreshed on cancellation.
- **Messaging:** refetch after subscribing (closes a missed-message gap), read receipts only when visible, non-members see no chat or composer, attachment preview marker in the list, same file can be re-selected.
- **Database:** see the migration below.

## Migration added (not executed)
`20261231000000_012_repost_privacy_notification_dedupe.sql`
- Restrictive read policies on `reposts` and `reel_reposts`, so access can only narrow. Repost counts now exclude reposters the viewer may not see.
- A like, repost or follow repeated after its notification was read creates no second one.
- Unlike and unfollow remove the matching **unread** notification.

No earlier migration was edited. `supabase/tests/privacy_check.sql` gained two repost checks.

## Files modified
- `README.md`, `supabase/tests/privacy_check.sql`
- `src/pages/`: `Home.tsx`, `Reels.tsx`, `Activity.tsx`, `Conversation.tsx`, `Messages.tsx`
- `src/components/`: `SignedMedia.tsx`, `FollowRequests.tsx`
- `src/lib/`: `useUnread.ts`, `media.ts`
- New: `src/lib/useInfiniteScroll.ts`, `src/lib/channelName.ts`, migration 012, this report

## Tests executed
| Command | Result |
|---|---|
| `npm ci` | **Failed.** DNS `ENOTFOUND registry.npmjs.org` (no network in the sandbox); npm then printed "Exit handler never called" |
| `npm run typecheck` | **Failed.** No project dependencies; a global TypeScript 6 stopped on `baseUrl` deprecation (TS5101). The project pins TypeScript 5 |
| `npm run lint` | **Failed.** `eslint: not found` |
| `npm run build` | **Failed.** `vite: not found` |

Substitute checks (these do **not** replace the commands above):
- Type-check with hand-written stand-ins for missing packages: both V7 and V7(1) report errors caused by the stand-ins. The only additions in V7(1) are untyped-callback (implicit `any`) errors of the same kind.
- Pages bundled with esbuild and run in headless Chromium with a **fake** Supabase, router, auth and translations, without Tailwind: **22/22 passed** on V7(1), 12/22 on V7. Covered: Reels paging over 23 items, duplicates, autoplay, direct and invalid links, page and signing errors; Home scrolling over 35 items; Activity links and follow requests; chat non-member and read receipts.
- Attachment upload function with fake storage: **6/6** (image, video, PDF, text accepted; other type and empty file rejected).

The test harness is sandbox-specific and is not included.

## Reviewed in code only, not executed
- Repost and unrepost, duplicate blocking (unique keys exist on both tables), profile and follower-feed display.
- Triggers for all eight notification kinds: follow, follow_request, follow_accept, like, comment, reply, repost, message.
- Typing indicator, delivered/read updates, unread counts, live conversation list.
- RLS, storage policies and SECURITY DEFINER privileges. In the migration files, internal and trigger functions are revoked from client roles; callable ones check the caller. The live database may differ.

## Still to verify on staging (accounts A private, B follower, C stranger)
1. `npm ci && npm run check`.
2. Apply migration 012, then run `supabase/tests/privacy_check.sql` and `media_audit.sql`.
3. B reposts a post and a reel, then undoes both: check B's profile, a follower's Home, A's notifications.
4. Trigger each notification kind, open it, and watch the badge.
5. A and B chat on two devices with all four attachment types: typing, sent, delivered, read, unread.
6. C tries A's profile, direct post and reel links, a conversation URL and copied storage paths.
7. Autoplay, sound and scrolling on real iOS and Android browsers.

## Remaining limitations and decisions for you
- Anyone not blocked can message a private account.
- Follower lists and accessibility entries are visible to signed-in users; avatars are public; signed links last 15 minutes.
- Notifications for deleted posts or comments remain and may lead to "unavailable".
- Reel notifications use the wording "post".
- Reel placeholders still accumulate in the page (without video), and each keeps its repost-count queries.
- Delivered state updates only while the recipient has the app open.
