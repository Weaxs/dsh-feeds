# Feeds

Read RSS, Atom, RSSHub and social posts in Pi Roam 1.12. Open **Feeds** from **Switch app** (⌘K on Mac) or add it beside a conversation with **+** in Coding. Click **Add feed**, preview a blog or profile, then confirm the subscription. Import an OPML file from **Reading settings**.

## Install from a local package

On the machine running Pi Roam, install the package into a directory you will keep. Replace the example filename with the actual tarball.

```sh
folder="$HOME/.local/share/pi-roam-feeds"
mkdir -p "$folder"
npm install --prefix "$folder" --legacy-peer-deps --ignore-scripts "$PWD/pi-roam-feeds-<version>.tgz"
pi-roam plugin install "$folder/node_modules/pi-roam-feeds"
```

Pi Roam links the folder. Keep it in place. For an upgrade, repeat the npm install with the new tarball and run `pi-roam apply`. On macOS, if the CLI is missing from PATH, use the runtime included in the app.

```sh
runtime="/Applications/Pi Roam.app/Contents/Resources/runtime"
"$runtime/node/bin/node" "$runtime/pi-roam/node_modules/@earendil-works/pi-roam/dist/pi-roam.js" plugin list
```

## Data and permissions

- Only Pi owners can open the reader. All owners of one Pi share its library. Feeds stores the library in `pi-roam-feeds/reader.sqlite` under the Pi data directory and keeps its dedicated Chrome profile beside it. DSH data stays separate. OPML transfers subscriptions only. Reading position, layout and Read Later are local to the client.
- While the Pi server runs, background refresh checks RSS and RSSHub every 30 minutes and browser sources hourly by default. Install Chrome on that machine for browser sources. Sign in yourself in the dedicated window when required. The server loads images from public URLs. Video links open separately.
- Select text and choose **Ask Pi** in a Coding pane to append a question to the matching conversation draft. Send it yourself. The full app copies the question, as does the pane when no unique composer is available.
- Agent access starts off. The checkbox above the pane enables `feeds_search` and `feeds_read` for the entire session, including its other conversations. This gives read access to all saved feeds. Only enable it in a trusted session. All panes for the session show the same switch. Turn it off in any pane or close the pane that granted access to withdraw it. If the browser disconnects, the grant expires within 30 seconds. Content already returned may remain in the chat.
- Translation, classification and similar-article detection use the local Pi CLI and its configured providers. Install `pi` on the server and select a default model in Pi CLI or choose a model in Reading settings. Roam chat can use a different model. Feeds sends text to the selected model, which may charge for usage. Automatic translation asks first. These requests run without tools, MCP, extensions or saved CLI sessions.
