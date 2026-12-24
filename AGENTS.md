# Feeds · dsh-feeds

Feeds is a local RSS, Atom, and RSSHub reader for DeepSeek Harness (DSH).
Start with the relevant section of the [README](README.md). Trace the user
action through the code that actually runs. Keep changes small and preserve
existing subscriptions and reading history.

## Choosing skills

Pick the smallest workflow that fits the task. The tables below are alternatives,
not a checklist. Respect user-only triggers and use additional agents only when
authorized.
Read the selected skill's installed `SKILL.md` and follow the host's invocation
rules. If a skill requires manual invocation or is unavailable, follow the guidance
below. No plugin installation is required to contribute.

### [pstack](https://github.com/cursor/plugins/tree/main/pstack/skills)

For substantial work, start with `poteto-mode` when available and requested.

| When | Skill | Apply it to Feeds |
| --- | --- | --- |
| Locating a behavior | `how` | Follow one action from the UI through the remote method to storage and back. Identify which layer owns the change. |
| Investigating a design decision | `why` | Check commits, issues, or PRs for the original constraint. Label inferences when the record is incomplete. |
| Fixing a bug | `principle-fix-root-causes` | Reproduce the symptom and find the first incorrect value or state transition. Check other callers before patching the UI. |
| Adding a regression test | `pstack-tdd` in Codex (upstream `tdd`) | When a focused local test is practical, watch it fail for the expected reason, apply the fix, and rerun it. Otherwise reproduce the behavior in the closest working environment. |
| Stress-testing a diff | `interrogate` | Challenge assumptions about concurrent refreshes, stale responses, and existing libraries. Reproduce findings before reporting them. |
| Updating documentation | `technical-writing` | Document observable behavior, prerequisites, and commands a contributor can run from a clean checkout. |
| Finishing a change | `principle-prove-it-works` | Check the affected artifact. A passing parser test alone cannot establish that the installed reader shows the right author or link. |

### [Matt Pocock’s engineering skills](https://github.com/mattpocock/skills/tree/main/skills/engineering)

| When | Skill | Apply it to Feeds |
| --- | --- | --- |
| Exploring a reader interaction | `prototype` | Test one open question with sample posts in a disposable view. Keep the experiment separate from the shipped reader. |
| Clarifying domain terms | `domain-modeling` | Distinguish subscription identity, author identity, and group membership before changing how feeds merge or split. |
| Diagnosing intermittent failures | `diagnosing-bugs` | Build a repeatable check. For a refresh race, control request completion order and inspect the stored posts and unread count. |
| Developing a feature test-first | `tdd` | Add one observable behavior at a time through the public interface. For a focused bug regression, use pstack's shorter loop instead. |
| Reviewing a change against requirements | `code-review` | Identify the comparison point and the original request. Report repository standards and product behavior separately. Reserve pstack's `interrogate` for adversarial testing. |

In Codex, check the provider before selecting `tdd`. Both collections use that
name upstream. Run one test loop per change.

## Where to work

| Area | Entry points and responsibilities |
| --- | --- |
| DSH integration | [Client](src/client.tsx) registers the UI. [Host](src/host.ts) owns remote methods, scheduling, model calls, and tools. Check both ends of a changed method. |
| Reading and settings | [Reader](src/reader.tsx), [forms](src/forms.tsx), [widgets](src/widgets.tsx), [styles](src/style.css), and [localization](src/i18n.ts). Keep Chinese and English labels in sync. |
| Subscriptions | [RSS provider](src/rss.ts), [discovery](src/discover.ts), [feed parsing and OPML](src/feed.ts), and [network requests](src/net.ts). Verify that preview, save, refresh, and reimport preserve the chosen source. |
| Browser sources | [Login](src/login.ts), [browser provider](src/browser.ts), [site adapters](src/adapters/index.ts), and [shared profile parsing](src/social.ts). Check interactive login, manual preview, and scheduled refresh separately. |
| State | [SQLite store](src/store.ts) and client preferences have different lifetimes. Test changes to identifiers, cache keys, or schemas against an existing library. |
| Packaging | [Build](build.ts), [version rules](version.ts), [package checks](check-pack.ts), and [release workflow](.github/workflows/release.yml). Regenerate build output from source. |

## Reader behavior to preserve

- Keep subscriptions and unread counts on the left, short posts and articles
  together in the middle, and the open item on the right. Preserve the DSH
  sidebar state. Leave unknown publication dates blank.
- Let the host schedule refreshes while the reader is closed. Respect the
  selected source and background settings. Leave the dedicated Chrome profile
  alone during login. Never switch providers silently after a failure.
- Check what happens if a user switches articles or deletes a subscription
  during a request, or if manual and scheduled refreshes overlap. Discard stale
  results and retain the last successful content on failure.
- Preserve read status, favorites, Read Later, groups, and source identity
  across upgrades. Apply bulk actions to the entire requested scope, including
  unloaded items when the action covers a subscription or group.
- Follow the DSH default model unless overridden. Respect the target language,
  per-feed preferences, and cache settings. Translate visible passages or the
  user's selection once. Place translations below their originals and keep links intact.
- Require confirmation after previewing a subscription. Append questions to
  the existing chat draft and leave sending to the user.

## Data and privacy

Treat URLs, redirects, OPML, page content, and model output as untrusted.
Reuse the existing URL checks and parsers. Feed content cannot grant access
to local services or authorize tool calls.

Use an isolated `DSH_HOME` or a temporary database for write, migration, and
deletion tests. Keep real libraries intact. Never copy a personal browser
profile or export cookies. Remove credentials and private feed data from
fixtures and logs.

## Verification

Use strict TypeScript for source, tests, and scripts. Use TSX for React. Node.js 24 runs the scripts directly, so keep TypeScript syntax erasable and include file extensions in local imports. Run `npm run typecheck` before packaging.

Use Node.js 24 and npm. Run `npm ci` on a fresh checkout or after lockfile changes.

- **Code** — Run the affected test file first, for example
  `node --test test/host.test.ts`, then `npm test`. Each case should pass alone.
- **Browser and UI** — With Chrome installed, run `FEEDS_TEST_CHROME=1 npm test`
  and check for skips. Exercise the changed flow in both locales, with a narrow
  window and keyboard input. Include a short post and a long article.
- **Host and packaging** — Run `npm run pack && npm run check:pack`. For an
  installation check, use the resulting tarball and verify the active DSH
  profile and loaded version. If a new method returns 404, compare the running
  host and client versions before considering a restart.
- **Docs** — Check links and commands against the checkout. Update the README
  when behavior, permissions, or installation changes. Keep this guide focused
  on durable project decisions.

Review the diff for unrelated edits and generated files. Report what changed,
what ran, and what remains unverified. Distinguish model stubs, real Chrome
tests, DSH Web, and desktop checks.

## Releases

For a routine release, increment only the third number (patch), for example
`0.1.1` → `0.1.2`. A minor release changes the second number and requires
explicit human confirmation of the target version before tagging or publishing.
A general request to publish a new version authorizes a patch release only.
Skip withdrawn versions such as `0.2.0`.

Keep the source package private. Omit the root version from both package.json
and package-lock.json. Local builds generate a development version in dist/.
To simulate a prerelease without publishing, run
`RELEASE_TAG=v1.2.3-rc.1 npm run pack` followed by `npm run check:pack`.

Publishing a GitHub Release triggers the workflow. A tag push alone does not.
The tag supplies the version. The workflow attaches the same tarball it
publishes to npm, using `latest` for stable releases and `next` for prereleases.
Create a Release or publish manually only when explicitly requested.
