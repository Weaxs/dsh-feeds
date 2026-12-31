# Feeds for DeepSeek Harness

Read a blog post, catch up with a photographer on Instagram, or translate a paragraph without leaving [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

Pick a writer on the left, skim their posts in the middle, and read on the right. Short updates and long essays share the same timeline. If you follow someone in several places, right-click a feed to group their accounts under one name.

![Feeds showing a travel essay alongside short posts and unread counts](https://raw.githubusercontent.com/Weaxs/dsh-feeds/main/docs/images/reader.png)

*The screenshots use sample subscriptions and text.*

## Pi Roam

[Feeds for Pi Roam](roam/README.md) uses the same reader, subscription logic and storage format. The separate `pi-roam-feeds` package adds a full app and a Coding conversation pane. Its data and Chrome profile belong to the Pi server. You can transfer subscriptions with OPML. The Pi CLI provides translation and model selection independently of DSH.

From the repository root, build the Roam tarball with the commands below. Use Node.js 24 for the root project and the Node.js runtime required by Pi Roam for its SDK and plugin checks (1.12.0 requires Node.js 26.15.1 or later).

```sh
npm ci
npm ci --prefix roam --ignore-scripts
npm run pack:roam
pi-roam plugin check "$PWD/roam/dist"
```

Follow the [local installation instructions](roam/README.md#install-from-a-local-package) with the resulting tarball. The DSH build and release workflow still produces only `dsh-feeds`.

## Try it

Feeds accepts all DSH versions, including prereleases. Features depend on the APIs available in your DSH version. Download the plugin `.tgz` from [Releases](https://github.com/Weaxs/dsh-feeds/releases) or [build it locally](#build-from-source) if there’s no release yet.

1. In DSH Desktop, open **Plugins**, add a third-party plugin, and enter the absolute path to the `.tgz`. Enable it and keep the file in case DSH needs to reinstall it.
2. Open **Feeds** in the sidebar and click **+**. Paste a blog URL, an RSS or Atom feed, or a social profile. Try `https://www.ruanyifeng.com/blog/atom.xml` for a first read.
3. Check the preview, choose a group and translation scope, and click **Subscribe**. With an empty library, you can preview the example blog from the add dialog without subscribing. If you already have an OPML file, import it in **Reading settings** and refresh.

When you open Feeds, the host checks npm for a newer stable version of `dsh-feeds`. If npm is unavailable, it tries registry.npmmirror.com. Results are cached for one hour. No subscription data is sent. Click the badge beside the Feeds title to open the plugin details in DSH. If your host lacks plugin navigation, the badge opens GitHub Releases. Feeds never installs updates automatically. Local development builds skip the check.

For DSH Web, run these commands on the machine hosting DSH.

```sh
dsh plugin --profile web add "/absolute/path/to/dsh-feeds-<version>.tgz"
dsh web
```

## Follow a profile

In **Add feed**, choose **Find an author across platforms**. Search sends the name to Wikidata. Results can include an official website, X, Instagram, Weibo and YouTube. Wikidata coverage varies, and a website may have no discoverable feed. Check each URL, preview the accounts you want, then select and confirm. Selecting multiple previews groups the new feeds under the author on this device. If one fails, successful subscriptions remain available.

| Source | What to paste | How Feeds gets the posts |
| --- | --- | --- |
| Blog or newsletter | A website or feed URL | RSS or Atom, with feed discovery on websites |
| Instagram | `https://www.instagram.com/instagram/` | Chrome by default, or RSSHub |
| X | A profile URL or `@handle` | Chrome by default, or RSSHub |
| Zhihu | A profile URL | Chrome for activity, or RSSHub for activity, answers, and articles |
| Weibo | A numeric UID or profile URL | Chrome |
| Xiaohongshu | A profile URL, profile ID, or share text | Chrome |
| Qieman | A user profile URL or numeric user ID | Chrome, for posts and articles your account can view |
| Jike | A profile URL, okjk.co share link or user ID | RSSHub, with public profile fallback if rsshub.app fails |
| Other RSSHub sources | An `rsshub://` URL or a route under **Advanced** | Your chosen RSSHub instance |

**For Instagram**, paste the profile URL or select **Instagram** before typing a username like `@photo.diary`. A bare `@handle` otherwise defaults to X. Feeds reads the profile grid. You’ll get thumbnails and links to posts and Reels, sometimes with an image description in place of the caption. Stories aren’t included. Instagram may ask you to sign in during a later refresh even if the first preview worked. Your saved posts stay available.

**Missing something in Today?** Look in **All feeds** or select the account. Today includes yesterday in a separate section. Posts without a publication date stay out of both days. Feeds leaves their timestamps blank.

### If a site asks you to sign in

Install Google Chrome on the machine running DSH. Leave the feed dialog open and sign in yourself in the dedicated Chrome window. Instagram opens a dedicated Chrome window without automation by default so you can complete verification manually. Quit it after signing in. For other platforms, Feeds detects the account controls and closes the window automatically. If it stays open, quit that Chrome instance (⌘Q on macOS, Alt+F then X on Windows). To switch accounts or sign in without automation, uncheck **Close dedicated Chrome after sign-in** before opening Chrome. Feeds retries the preview after Chrome exits and reuses the session next time. Your everyday browser profile stays separate.

Feeds expands posts on X, Weibo and Zhihu when the profile offers an inline text control. Opening a post that is still folded, an Instagram post or a Xiaohongshu note loads the text in the dedicated Chrome session and saves it locally. If the site blocks access or has no caption, the preview and original link remain available. Refresh a subscription to update previously truncated posts still on the profile.

Sites can limit access, omit older posts, or change their layout. Click the failure count at the bottom of the sidebar to see the next retry or retry a feed yourself in **Subscription health**. With background refresh enabled, Feeds retries rate limits and empty timelines after two hours, then four, then eight hours. Other temporary browser errors retry after one hour, then two, four and eight hours. Sign-in requests, permission errors and access denials pause automatic retries until you take action. To use [RSSHub](https://docs.rsshub.app/) instead, choose a supported route under **Advanced** before subscribing. For X quotes, **View original** opens the outer post. The quote links to the source post and its article when Chrome receives those links.

### Switch RSSHub instances

**Reading settings** sets the default instance for new subscriptions. Choose a [public instance](https://rsshub-docs-mirror.github.io/guide/instances) or enter your own URL. Different instances support different routes.

For an existing RSSHub feed, open **Manage feed**, choose another instance and select **Preview instance**. This sends the route to the selected server. Only use public routes on third-party instances. Check the sample posts, then select **Confirm switch**. Feeds keeps saved posts and reading history. If the preview fails, the current instance stays in use. Feeds never rotates through public instances automatically.

## Catch up without losing your place

- In **Today**, switch between **All**, **Articles** and short **Posts**. Pin feeds to add a **Pinned** filter. Filters include yesterday’s section. Today’s summary estimates reading time from available feed text, using excerpts for older entries. Three or more consecutive short posts from one author on the same day fold together. Expand the group to read each post. The caught-up message covers today only and appears in **All** once today’s items are read.
- Open a feed to check for a matching name or a refresh problem. **Review accounts** opens the author picker. Check the platforms and select the accounts before saving. You can also choose **Group by author** from the feed’s list menu.
- Double-click a desktop list item for focused reading, or press **F**. In unread-only mode use **F**, since opening an item removes it from the unread list.
- Use **Reading settings** to change typeface and line spacing, hide unread counts or disable folding.
- Paste an X post or a numeric Weibo profile or post link into **Add feed**. Check the detected account and preview before you confirm.
- Open **Reading settings → Browser accounts** to check a platform or sign in again. The status reflects the last fetch. Keep settings open while signing in. When the dedicated Chrome exits, Feeds retries all feeds on that platform.
- New posts wait behind a **↑ new** button while you read. Click it to jump to the top. Switching feeds also shows the latest posts.
- After marking a feed, group, or list as read, click **Undo** within eight seconds to restore just the posts that were unread.
- Open a photo and use the arrow keys or swipe to browse. Choose **Expand** to scroll through a tall image. Some profiles only expose a cover photo. Videos without a direct stream open on the original site.

## Read in another language

Click the translation icon above a post, or select just the sentence you’re stuck on. By default, the translation sits below the original. You can change the placement, target language, and model in **Reading settings**. The interface follows DSH’s English or Chinese setting independently.

<img src="https://raw.githubusercontent.com/Weaxs/dsh-feeds/main/docs/images/translation.png" alt="English paragraphs followed by their Chinese translations in the reader" width="520">

If the model refuses a batch, Feeds tries smaller groups to isolate the affected text. This can incur additional model charges. Other titles, previews, and paragraphs can still translate. A failed passage keeps its original text and has its own **Retry** button in the article.

**New libraries ask before translating automatically.** Choose body only, list and body, or manual translation when foreign text appears. Existing libraries keep their settings. With automatic translation enabled, visible foreign-language paragraphs and the titles and previews of unread posts or posts you open go to your selected model, which may charge for usage. Feeds starts with the DSH default model and Simplified Chinese. Turn off list translation if you only want to translate posts you open. Turn off automatic translation entirely to translate on demand. Language detection runs locally and can misidentify short phrases. Select the original text and choose **Translate** to bypass the language check.

You can also select a passage and ask DeepSeek about it. Feeds appends the passage to a chat draft. You decide when to send it. Select text for **Explain** or **Fact-check**, or choose **One-minute summary** from the article menu. From **Article actions**, **Trace this author’s views** and **Compare other authors** draft questions asking DeepSeek to search your library and cite sources. Coverage depends on saved posts and the tools available in your chat.

Choose **Compact list** in the list’s **⋯** menu to hide article summaries and limit titles and short posts to two lines. Choose **Standard list** to switch back.

Feeds remembers your last source, selected post and reading position on this device. Settings save automatically. Use **Back** or **Esc** to return to the reader. Light and dark colors follow DSH.

- Choose **Posts** in Today to read consecutive updates without folding them by author or clipping their previews to a few lines. Open a post for longer text and media included by the source.
- Press **/** to search the current list by title, author, source, excerpt and local text. Matches include previously extracted articles. Typing a search does not start automatic translation of unopened results. Press **Enter** to open the first result at the matching passage or **Esc** to return to your previous place.
- Pick a list style from **⋯** while viewing a feed. Its choice also applies in mixed lists. Instagram and Xiaohongshu use **Photo list** by default. Click a cover to browse the images included in the post.
- Choose **Read full article** to fetch a public page in the reader. Feeds extracts text, links and media locally and caches the result. If a page requires sign-in or hides its text, the original link is still available.
- Right-click a feed to mute it for seven days or indefinitely. Muted feeds keep refreshing and stay available directly, in Starred and in Read Later. Their posts stop appearing in combined lists and unread counts.
- Use **Refresh all feeds** beside the sidebar title to check every active subscription. Press **R** to refresh only the current scope. In Starred and Read Later this checks just the active feeds represented in that collection. Empty collections make no requests.
- **Subscription health** in Reading settings lists sign-in problems, failed requests and feeds with no successful refresh for seven days.
- In **Read later**, a read post leaves the queue after the end stays visible for three seconds. Linked summaries stay in the queue until you load the full text or remove them with **B**. For older entries with unknown content type, Feeds also keeps one-screen previews and text matching the excerpt. The open item stays visible until you move on. Stars are preserved. For bookmarked articles, **Save full text offline** fetches and caches the text on this device. Images and videos may still need a connection. Changes to the source text or link invalidate the saved copy.

## A few shortcuts

| Key | Action |
| --- | --- |
| J / K | Next / previous post |
| / | Search |
| U / M | Show unread only / toggle read status |
| B / S | Save for later / star |
| F / Esc | Enter focus mode / leave it |
| R | Refresh |

Right-click a feed or group to rename it or mark it read. **Unsubscribe** removes the feed immediately. Click **Undo** within eight seconds to restore it with its history. After that, only starred posts and posts saved for later are kept. Drag feeds between groups or drag the column dividers to make more room for the article.

<details>
<summary>Reading history, filters, and refresh timing</summary>

- Opening a post marks it read. In the regular view, the first post also counts as read after about eight seconds of focused reading. In unread-only mode, open a post to mark it read.
- On first import, dated posts older than 24 hours start as read. Unsubscribing keeps starred posts, posts protected by any Read Later list registered with this library, and their cached translations. Other posts from that feed are deleted. Subscribe again to reconnect saved posts.
- **List actions → Find duplicates with AI** asks before sending the indicated number of titles and excerpts to the selected model. Usage may incur charges. Review matches by expanding them or choose **Undo AI grouping**. This only changes the current view. Changing the comparison set clears the groups.
- Duplicate grouping and AI filtering are optional. A filter sends source names, titles, and excerpts to your model. Starred and saved posts stay visible. Clear the rule to stop filtering.
- Feeds checks RSS and RSSHub every 30 minutes and browser sources hourly while the DSH host is running. When a feed supplies an ETag or Last-Modified date, Feeds can check for changes without downloading unchanged content. Browser previews and refreshes start in headless Chrome. If X returns HTTP 403 on navigation or no original posts, Feeds retries in a minimized window and shares it across consecutive X refreshes. Signing in opens a visible window. You can switch off background refresh for X or for all sources. Quitting DSH pauses refresh.

</details>

<details>
<summary>Local data and privacy</summary>

- The library lives in `DSH_HOME/storages/dsh-feeds/reader.sqlite`. The dedicated Chrome session lives in `x-chrome` beside it. Feeds doesn’t export cookies. Reading position, layout, and Read Later are local to the client. Each client sends its Read Later post IDs and a random client identifier to the DSH host to protect those posts during unsubscribe. After upgrading, open Feeds once on each client before unsubscribing elsewhere.
- Feeds builds a local text index in the background. It takes extra disk space. You can still search while the index builds, including one- and two-character queries.
- Changing models keeps existing translations for the same text and target language. New translations use the selected model. Unused translations expire after seven days. Opening the post again can translate it again. Disabling the cache skips reads and writes while cleanup continues.
- Feed requests accept public HTTP(S) URLs and an explicitly configured local RSSHub instance. The response limit is 12 MiB. Domains resolved by a local TUN proxy to `198.18.0.0/15` work without extra settings. Direct URLs using those IP addresses are blocked.
- The DSH host fetches HTTPS images from `*.sinaimg.cn` with a Weibo Referer and no cookies. Other remote images and videos load directly from their hosts.
- OPML exports contain feed URLs, which can include private parameters. Keep them private. Other readers may not recognize browser feeds. Import deduplicates by URL and keeps the innermost group.
- DSH agents can search the library with `feeds_search` and read one or more posts with `feeds_read`.

</details>

## Build from source

Use Node.js 24 and npm. The plugin, tests, and build scripts use TypeScript in strict mode. With Chrome installed, run the same browser tests as CI.

```sh
npm ci
npm run lint
npm run typecheck
FEEDS_TEST_CHROME=1 npm test
npm run pack
npm run check:pack
```

Biome checks source files, tests and build scripts. Errors fail CI. The overrides in `biome.json` report selected rules as warnings in files with existing findings. `npm run pack` runs `npm run build` before packing.

The installable `.tgz` appears in the project root. Without Chrome, `npm test` skips browser tests. On Linux without a display, run `FEEDS_TEST_CHROME=1 xvfb-run -a npm test` for the minimized-window test. DSH supplies React and its SDK. See [third-party notices](THIRD_PARTY.txt).

Publishing a GitHub Release builds and verifies the package from its tag. The [workflow](.github/workflows/release.yml) uploads the same tarball to GitHub and npm. Stable versions use `latest` and prereleases use `next`. A tag push alone won’t publish anything. Keep the source manifest private and unversioned.
