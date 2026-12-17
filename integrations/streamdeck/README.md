# WorshipPresenter Stream Deck control

This SDK 2 plugin exposes one keypad action that calls the authenticated WorshipPresenter operator API. It supports cue next/previous/live, output black/logo/clear, timer start/stop, macro IDs and stage messages. The default action is **Next cue**.

## Build and install

1. Run `npm run streamdeck:package` from the repository root (Node 22.12+).
2. Open `dist/streamdeck/com.worshippresenter.control.streamDeckPlugin` with Stream Deck Desktop 6.4+ on Windows 10+ or macOS 10.15+.
3. In WorshipPresenter Settings → Remote Control, enable the remote server and copy the **operator** token. Do not use the stage or monitor token.
4. Add **WorshipPresenter Control** to a key. Set the host (default `127.0.0.1`), port (default `9090`), token and action in the property inspector; click **Save**.

The host, port and operator token are stored in Stream Deck’s local global settings. Key actions are stored per key. LAN HTTP is unencrypted; use loopback unless you explicitly trust the network. The plugin never stores credentials in this repository. An action shows OK on HTTP 202 and an alert if the app is unavailable or the request is rejected.

Run `npm run streamdeck:build` for an unpacked plugin directory. The package is a ZIP archive with the `com.worshippresenter.control.sdPlugin` folder at its root. Physical Stream Deck and Stream Deck Desktop installation/marketplace acceptance are not verified in this repository.
