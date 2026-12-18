# WorshipPresenter

WorshipPresenter is an Electron + React presentation system for church services and live events.
It provides operator controls for songs, scripture, media, display routing, and live output windows.

## Highlights

- Ribbon-first operator UI with contextual tools and always-available output actions.
- Live presentation workflow: `Preview -> Live` with `BLACK`, `LOGO`, `CLEAR`, and clean End Live standby.
- Song and slide editors with sequence management, multi-layer composition, styling, and image/video backgrounds.
- Scripture picker with instant reference/text search, translation switching, chapter browsing, multi-verse selection, and send-to-live.
- Live Scripture: microphone transcription, spoken reference and quotation detection, automatic display, and locally saved service notes.
- Media gallery with folders, import flow, inspector actions, and preview/live handoff.
- Display settings workspace for output geometry, aspect controls, and role routing.
- Toast notifications for important operator actions and workflow feedback.

## Tech Stack

- Electron for desktop runtime and output windows.
- React + TypeScript for renderer UI.
- Zustand for operator state management.
- SQLite for local data persistence.
- Esbuild + TypeScript build pipeline.

## Workspace Structure

- `src/main` - Electron main process, IPC wiring, DB setup.
- `src/preload.ts` - secure renderer API bridge.
- `src/renderer/app` - operator app UI and state.
- `src/renderer/app/components` - output, media, scripture, and UI primitives.
- `dist` - compiled output (generated files).

## Getting Started

### Prerequisites

- Node.js 22.12+
- npm 10+
- Windows/macOS/Linux desktop with graphics output support
- Optional for private speech: Python 3.10+ and internet for the first model download

### Install

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

### Build and verify

```bash
npm run build
npm run check
npm audit --omit=dev
```

### Browser preview

```bash
npm run preview
```

Open the printed URL. The preview opens Live Scripture and supports manual verse detection and notes, media import (25 MB per file), slide drafts and custom themes. Browser files, drafts and themes are stored locally when IndexedDB is available; this is separate from desktop SQLite. Desktop-only controls, local Whisper, and physical outputs require Electron; browser speech uses the system default microphone and may send audio to the browser speech provider. `npm run test:browser` runs the HTTP and Electron-style `file://` renderer smoke tests; install Playwright Chromium with `npx playwright install chromium` if it is not already available. The file-mode test simulates the Electron asset bridge; actual Electron installation and hardware remain separate release gates.

## Core Workspaces

### 1. Console

- Service order list (drag reorder, current/next indicators).
- Preview and Live monitor cards.
- Output preview matrix with quick status.
- Start up to four camera previews; route camera, screen, HTTP(S) network or generated solid/gradient/color-bar/grid sources independently to outputs in full-frame or picture-in-picture mode. Adjust geometry, opacity, fit and above/behind-slide stacking; routed sources appear in output multiview tiles. HTTP network media may be blocked by mixed-content rules on HTTPS browser previews.
- Generated sources can react to opt-in audio input. Start/stop it explicitly in Console; only normalized amplitude is shared with routed native/browser/paired outputs, never audio samples. Sensitivity and smoothing are configurable; reduced-motion preferences suppress reactive scaling.
- Browser-only selected-output recording: choose the matching output tab in the sharing prompt, then stop/download a silent WebM/MP4. Recording is capped at 60 minutes/500 MB.

### 2. Library

- Song-focused resource browsing with category filters.
- Search, sort, and grid/list viewing.
- Fast jump into editor from selected entry.

### 3. Song Editor

- Section sequence lane (intro/verse/chorus/etc.).
- Live preview stage with transposition and chord visibility controls.
- Inspector for background, gradient, color, opacity, blur, and typography settings; save complete custom themes as templates.

### 4. Scripture

- OT/NT explorer and chapter navigation.
- Translation and dual translation support.
- Verse selection + send-to-projector in one action.

### 5. Live Scripture

- Open **Live Scripture** from the sidebar or command palette. Choose **Local Whisper** (private/offline after setup) or **Browser speech** (online fallback).
- Select a connected microphone in local mode; browser speech uses the system default device. Start listening and monitor the level meter and transcript.
- Explicit English references such as `John 3:16`, `John chapter three verse sixteen`, and `1 Corinthians 13:4-5` can display automatically. Distinctive quotations require repeated observations; ambiguous matches require approval.
- Preview, send live, or queue detections; notes are generated and saved locally with the transcript and can be exported as Markdown, text, or JSON. The manual analysis box works without a microphone.
- If needed, choose **Install local engine** in the desktop app, or run `npm run speech:setup` from a development checkout. The first setup downloads dependencies and the multilingual Whisper `base` model; subsequent local transcription is offline. Set `WORSHIP_WHISPER_MODEL=small` before setup for higher accuracy if your hardware supports it.
- Local Whisper defaults to CPU with int8 computation. Set `WORSHIP_WHISPER_DEVICE=auto` to try CUDA with CPU fallback, or `cuda` to require a working CUDA installation. Restart the local engine after changing the setting.
- KJV is bundled offline (31,102 verses, 66 books). Other translations must be installed/imported; review their licenses before redistribution. Reference and quotation matching currently targets English.

### 6. Media

- Media type filters and folder tree navigation.
- Grid/list browser, search, and sorting.
- Inspector actions: send preview, send live, add to schedule, delete; relink missing files without duplicating assets.

### 7. Settings

- Grouped displays, routing/windows, canvas/geometry, stage display, branding and workspace controls. In the desktop app, detected secondary screens open as live outputs; set the operating system to **extend** (not mirror) displays. With no secondary screen, the audience output opens as a resizable primary-screen window. If a projector disconnects, its output is recovered windowed on the primary screen. Use the window title bar or **Settings → Routing & Windows** to show, minimize, resize, fullscreen or close it; opening an output again restores the current live feed. Video and lower thirds use the same live compositor in either placement.
- Output roles: Primary, Extended, Stage, Alpha/Key Fill, Stream, Lobby and Confidence. Confidence follows stage privacy.
- **About → Export diagnostics** downloads a bounded report without raw errors, tokens, audio, transcripts, project names or media paths.
- Custom theme presets, overscan, and NDI status (native adapter required).

### 8. Slide Designer

- Compose text, scripture, images, videos, shapes and overlays on visible layers.
- Preview/send live through the same compositor; save project scenes or browser drafts. Grouped overlays, keyboard movement/selection and slide preview/live/end actions are supported.
- Apply repeatable ordered visual effects (brightness, contrast, saturation, hue, blur, grayscale, sepia, invert and opacity). Image/video elements accept 3D `.cube` LUTs (2–33) with strength; native files are read through a bounded canvas-safe bridge (100 MB), and remote media must allow CORS. LUT processing is capped at 1280×720 for stills and 960×540 at 24 fps for video.
- Export a silent scene video (text, shapes, images and video) for 1–300 seconds, including ordered filters and media LUTs; rich inline styling and audio-inclusive/advanced rendered export are not supported.
- Import PDF pages as slide images or basic PowerPoint `.pptx` text and embedded images as editable scenes (up to 50 MB / 200 slides). Legacy `.ppt`, animations, transitions, charts and embedded media are not imported.

### 9. Automation

- Save macros and timers, edit cue actions, and configure OSC, MIDI input/output and Art-Net UDP DMX actions. MIDI input is started manually in Automation; MIDI quarter-frame/full-frame timecode can auto-start or synchronize timelines at 24/25/29.97 drop-frame/30 fps.
- Paired remote roles support operator playlist/preview/live controls, stage timer/notes and read-only monitor multiview/health. LAN access is opt-in and unencrypted; use a trusted network.
- Calendar events fire once with a 60-second grace period; events older than that are marked missed, not replayed. Timelines execute ordered macro offsets while the operator app remains open, even when switching workspaces.
- Build the Stream Deck SDK 2 plugin with `npm run streamdeck:package`; see [the integration guide](integrations/streamdeck/README.md) for installation and token setup. Physical MIDI, DMX and Stream Deck acceptance remains separate.

## Notification System

The operator UI includes unobtrusive bottom-right toast notifications for key actions:

- output mode changes (`BLACK`, `LOGO`, `CLEAR`)
- `Go Live` transitions
- schedule updates
- media import and routing
- display settings apply/reset

Notification tone levels:

- `info` for neutral workflow updates
- `success` for completed actions
- `warn` for cautionary or disruptive state changes

## Data and Persistence

- Songs and sections persist in SQLite (`songs`, `song_sections`).
- Schedule entries persist in `schedule_items`.
- Media and folder metadata persist in `media_assets` and `media_folders`.
- Theme templates persist in SQLite `themes` (complete style fields in `settings_json`); browser preview uses IndexedDB for custom themes, media and slide drafts when available.
- Operator pane sizing is persisted in local storage for fast layout recall.

## Design System Direction

The UI targets a premium dark navy presentation style:

- tonal layered surfaces
- compact uppercase metadata labels
- light glass effects and subtle elevation
- restrained motion for live-state confidence

Primary fonts:

- Headline: `Manrope`
- Body/UI: `Inter`

## Safety and Operational Notes

- Keep output actions visible and immediately available at all times.
- Treat output windows as stateless render targets fed by serialized UI state.
- Prefer IPC-preload APIs from renderer; avoid direct main-process access patterns.

## Contribution Workflow

1. Implement in `src/renderer/app` (not `dist`).
2. Run `npm run build`.
3. Validate critical workflows:
   - preview to live transition
   - media to preview/live
   - scripture send-to-live
   - black/logo/clear
4. Commit only source changes you intend to ship.

## Production readiness

See [the production-readiness audit](docs/PRODUCTION_READINESS_AUDIT.md) for completed work, known limitations, release gates, and the prioritized plan. The [feature-parity roadmap](docs/FEATURE_PARITY_IMPLEMENTATION_PLAN.md) tracks broader hardware and integration work; the [release acceptance runbook](docs/RELEASE_ACCEPTANCE_RUNBOOK.md) records the remaining OS/device/signing evidence.

## Roadmap Suggestions

- Keyboard command palette and full shortcut map.
- Multi-select command bar for media bulk actions.
- Configurable transition presets per output role.
- Playlist-level timing and auto-advance tools.
