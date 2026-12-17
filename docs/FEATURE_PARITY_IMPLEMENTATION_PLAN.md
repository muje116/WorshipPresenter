# WorshipPresenter Feature-Parity Implementation Plan

## Goal

Evolve WorshipPresenter from a song/scripture presenter into an offline-first live-production platform: ProPresenter-style worship workflows, FreeShow-style accessibility and remote collaboration, plus selected Resolume-style visual/output capabilities.

The implementation preserves the Electron + React + SQLite architecture, but replaces its string-based live-slide state with a durable presentation scene model.

## Delivery checklist

Reviewed 2026-12-16 against the application, automated tests and the [production-readiness audit](PRODUCTION_READINESS_AUDIT.md). This checklist is the current delivery tracker; the phase descriptions below are design targets, not a status list. Current review: **55 checked, 23 unchecked** (8 P0, 4 P1, 11 P2). The baseline was **45 checked, 28 unchecked** (8 P0, 8 P1, 12 P2). The remaining items are explicitly classified below; unchecked does not mean unreviewed.

- **Checked** means the described software capability exists in the repository. It does not certify hardware or release readiness.
- **Unchecked** means work or acceptance evidence is still required. Partial features are called out explicitly.
- **P0** blocks a production release, **P1** improves operator reliability and usability, and **P2** expands parity after the core is stable.

### 1. Core show engine — implemented core, acceptance pending

- [x] Persist projects, playlists, cues, scenes, layers, elements, themes, Looks, stage layouts, timers, macros and project automation schedules in SQLite (schema 8).
- [x] Use canonical scenes for preview and live output, with per-output visibility and routing.
- [x] Preserve song arrangements, repeated sections, cue notes and current/next context.
- [x] Provide project and shared-library undo/redo, bounded history and atomic history writes.
- [x] Back up before schema upgrades and restore on failed migration.
- [x] Import/export portable project bundles with media manifests and path validation.
- [ ] **P0** Exercise upgrades, backup restoration and undo/redo on representative legacy and large databases on each supported OS.
- [ ] **P0** Verify offline bundle round trips on a clean second machine, including missing media and interrupted exports.

### 2. Scripture and worship authoring — implemented core, usability work open

- [x] Browse books, chapters and verses with independently scrolling areas and collapsible panels.
- [x] Search references and verse text instantly, select individual verses or ranges, and preview, queue or send selections live.
- [x] Copy selected scripture from the toolbar or inspector with reference and translation, including multi-verse selections. Desktop uses the operator clipboard bridge; browser mode uses the browser clipboard.
- [x] Save named scripture collections and dual-translation snapshots; support dual-translation presentation.
- [x] Bundle offline KJV and support Bible imports and catalog downloads with validation.
- [x] Capture local microphone audio for Live Scripture, transcribe with local Whisper, and detect English references and distinctive quotations.
- [x] Use CPU by default for local Whisper and recover from CUDA errors in automatic mode.
- [x] Search and select songs in the editor, edit sections, preview and send live; support font family, size, fitting, chords and transposition.
- [x] Provide canvas editing, layers, alignment, templates, rich text, fills, masks, effects and scene previews.
- [x] Import text, JSON, ChordPro, CCLI USR, OpenSong and OpenLyrics lyrics.
- [x] Manage media folders, tags, relinking, playback markers, fades, buses and upcoming-video readiness.
- [ ] **P0** Verify microphone permissions, disconnect/reconnect, offline transcription and transcription quality with real devices on supported OSes.
- [x] Provide selectable Console quick edits for text, scripture, overlays, timer labels, media sources and slide titles; preserve element styling.
- [x] Provide guided template repair for older slides: match template keys, names and types while preserving existing content and unmatched elements.
- [x] Provide grouped overlay composition, keyboard movement/selection, accessible element/layer controls and responsive Slide Designer/Console/Automation layouts; Chromium checks navigation at 390 px across workspaces and clicks saved macros without panel overlap.
- [ ] **P2** Evaluate non-English reference/quotation matching and additional licensed import formats.

### 3. Outputs and stage — implemented core, hardware gates open

- [x] Route canonical scenes to audience and stage outputs with independent Looks, geometry and audio mix.
- [x] Provide stage layouts, notes, messages, clocks, timers and next-cue context with audience isolation.
- [x] Provide preview/program monitors, output matrix, renderer health, local camera multiview and independent camera/screen/network source routing to outputs.
- [x] Support output lock, black, fade-to-black, logo, clear and display reassignment.
- [x] Support crop, rotation, slice mapping, edge feathering, safe guides and transparent output rendering.
- [x] Offer paired read-only browser audience/stage outputs with media range delivery and transport.
- [x] Preserve distinct primary, extended, stage, key-fill, stream, lobby and confidence roles; confidence follows stage privacy rules.
- [ ] **P0** Verify physical display reconnect, fullscreen assignment, stage isolation, audio routing and panic controls during a full service.
- [x] Provide routed-input multiview on each output tile and per-output source compositing: full frame/PiP, geometry, opacity, fit and above/behind-slide stacking.
- [ ] **P1** Verify advanced routed-source composition and output behavior on physical displays and projectors.
- [ ] **P2** Add mesh warping, LED mapping and validated native key/fill and 10-bit output.

### 4. Automation and control — implemented core, device support partial

- [x] Save macros, nested actions, timers and cue auto-advance with pause/resume and end-of-playlist handling.
- [x] Provide configurable keyboard shortcut profiles and conflict checks.
- [x] Provide role-scoped paired remotes and token-protected REST/WebSocket controls with loopback defaults.
- [x] Send OSC messages and feedback; receive explicitly mapped OSC actions with opt-in LAN access.
- [x] Configure MIDI input mappings for approved actions and decode MIDI quarter-frame/full-frame timecode.
- [x] Send note, control-change and program-change MIDI output from macros or a manual test; persist and reconnect the selected output.
- [x] Send native Art-Net UDP DMX from macros; preserve channel state and validate host, universe and 512-channel bounds.
- [x] Provide a buildable Stream Deck SDK 2 plugin with authenticated operator actions, per-key settings and packaged assets.
- [x] Persist calendar events and ordered timelines of saved macro actions; support manual start/pause/stop and MIDI-timecode auto-start/sync (24/25/29.97 drop-frame/30 fps).
- [ ] **P0** Verify role isolation, token handling, trusted-LAN warnings and recovery after network interruption in a full service.
- [ ] **P1** Validate MIDI input/output, MIDI timecode, Art-Net receivers and Stream Deck Desktop/physical keys.
- [x] Edit and execute slide/cue preview, live and end actions; support slide-linked audio play/pause, layer visibility, cue navigation, nested macros and media mute/unmute with deterministic action limits.
- [x] Complete paired web workflows: operator preview selection/playlist navigation, stage timer display, monitor multiview/output health and iframe readiness/reconnect; role-filtered state and REST health are covered by tests.
- [ ] **P2** Add native LTC/hardware SMPTE input; MIDI quarter-frame/full-frame timecode is implemented separately.
- [ ] **P2** Implement Ableton Link and operator/network failover.

### 5. Production integrations — largely planned

- [x] Preview up to four local cameras with explicit operator consent and no audio capture.
- [x] Report unavailable NDI honestly when no native adapter is installed.
- [x] Add routable camera, screen and HTTP(S) network sources with capability detection and independent output routing. Camera/screen frames use JPEG transport; network media plays directly.
- [ ] **P2** Integrate and verify native NDI send/receive, SDI, Syphon and Spout with vendor SDKs and real receivers.
- [x] Add selected-output browser capture/recording and basic silent scene video rendering (WebM/MP4), with cancellation, partial-data recovery, 60-minute/500 MB recording limits and 1–300 second scene exports.
- [ ] **P2** Add OBS/RTMP/Resi streaming and audio-inclusive/advanced rendered export; validate destination credentials and storage recovery.
- [x] Add generated solid-color, gradient, color-bar and grid sources with independent routing, optional gradient/grid animation and reduced-motion handling.
- [x] Provide basic parameter animation for shape fills (drift/pulse/hue) and generated gradient/grid sources with reduced-motion handling.
- [x] Provide 3D LUTs for image/video, ordered effect chains for visual elements and audio-reactive generated sources; amplitude is opt-in and shared with native/browser/paired outputs without broadcasting audio.
- [ ] **P2** Add physical and multichannel audio input/output routing with device health reporting.

### 6. Imports and collaboration — implemented core, integrations planned

- [x] Export portable bundles, text rundowns, printable PDFs and designed-slide PDFs.
- [x] Import supported Bible formats and lyric formats; report malformed files without stopping the whole batch.
- [x] Save Live Scripture notes locally and export Markdown, text and JSON.
- [x] Import PDF pages as slide images and basic PowerPoint `.pptx` text and embedded images as editable scene elements. Legacy `.ppt`, transitions, animations, charts and embedded media are explicitly unsupported.
- [x] Verify bundle/import workflows with an 8 MiB offline asset round trip, duplicate missing-path manifest handling, interrupted-export cleanup, PDF/PPTX HTTP and Electron-style file imports, 50 MB/200-slide guards and explicit unsupported-content reporting.
- [ ] **P2** Expand PowerPoint fidelity and third-party show formats (FreeShow, ProPresenter, EasyWorship shows, VideoPsalm and OpenLP) where licensing permits; existing lyric and Bible imports are separate.
- [ ] **P2** Add opt-in sync with revisions, conflict resolution, backups and media synchronization.
- [ ] **P2** Add localization infrastructure and translated operator content.
- [ ] **P2** Add licensed Planning Center, SongSelect/CCLI reporting and MultiTracks adapters; API access and redistribution rights are external dependencies.

### Operator experience and release gates

- [x] Provide searchable commands, songs, scripture and media, grouped navigation, collapsible panels and responsive layouts.
- [x] Separate preview from live, provide clear output overrides and expose actionable error states for core workflows.
- [ ] **P0** Run desktop end-to-end acceptance on Windows, macOS and Linux, including a complete service and clean install/upgrade.
- [ ] **P0** Verify physical outputs, stage privacy, local speech setup and hardware recovery; record results per OS and device.
- [x] Review dependency advisories: production audit is clean; 10 moderate development-only Electron packaging advisories are documented with compatibility constraints.
- [ ] **P0** Sign and validate installers where required and confirm third-party licensing; signing identities and legal approval are external dependencies.
- [x] Export privacy-bounded diagnostics from Settings → About (native save or browser download); omit raw errors, audio, transcripts, tokens, project names and media paths.
- [ ] **P1** Add long-session memory and latency budgets, crash recovery drills and accessible focus/contrast checks.
- [ ] **P1** Run usability sessions covering first-time setup, scripture copy, song editing, live recovery and keyboard-only operation; document findings.

### Remaining gates and ownership

| Priority | Remaining work | Closure evidence required |
| --- | --- | --- |
| P0 | Legacy/large database upgrades, backup restoration, undo/redo and offline bundle round trips on a clean second machine | Run the [release acceptance runbook](RELEASE_ACCEPTANCE_RUNBOOK.md) on each supported OS; attach database fixtures, logs and results. Synthetic 8 MiB round trips and interrupted-export cleanup pass locally. |
| P0 | Real microphone permissions/disconnect/reconnect, local Whisper setup/offline quality, physical displays and stage privacy, trusted-LAN remote operation, clean installs/upgrades and signing/licensing | Requires real devices, OS permissions, signing identities and legal/vendor approval; browser mocks and fake-camera tests are not acceptance. |
| P1 | Physical advanced composition, MIDI/DMX/timecode/Stream Deck, long-session latency/memory/crash recovery, accessibility contrast/screen-reader and usability sessions | Run device/OS and operator sessions; record measurements and findings in the runbook. Automated keyboard/labels/390 px checks pass. |
| P2 | Native NDI/SDI/Syphon/Spout, LTC/SMPTE, Ableton Link/failover, OBS/RTMP/Resi, physical/multichannel audio, mesh/LED/10-bit, third-party show formats, cloud sync, localization and licensed adapters | External SDKs, samples, endpoints, credentials or licensing where noted; localization and remaining advanced software are not production-core blockers. 3D LUTs, ordered effects and audio-reactive generated sources are implemented. |

### Verification sources

Automated coverage lives in `tests/`, including actions, overlays, routed source composition, generated visuals, recording/rendered video, remote roles/workspace/health/iframe pairing, bundle recovery, scripture selection, scene editing, persistence, speech, automation, MIDI/DMX/timecode, Stream Deck and slide imports. The review passed `npm run check` (typecheck and 42 Jest suites / 165 tests), `npm run build`, `npm run test:browser` (Chromium HTTP and Electron-style `file://` imports, 390 px workspace navigation, fake-camera PiP/full multiview, generated and audio-reactive visuals, 3D LUT pixel processing and ordered effects (including file-origin print with a mocked native canvas bridge), recording/rendered video, cue navigation/media/layer macros through a mocked Electron bridge and paired remote workflows), `python -m unittest discover -s tests -p test_whisper_server.py` (3 tests), `npm run streamdeck:package` and `npm audit --omit=dev` (0 vulnerabilities). `npm run test:e2e` was attempted: all five Electron tests were blocked before launch because the Electron binary download failed; browser/file smoke is not native Electron or hardware acceptance. The full dependency audit and remaining release blockers are recorded in the [production-readiness audit](PRODUCTION_READINESS_AUDIT.md); use the [release acceptance runbook](RELEASE_ACCEPTANCE_RUNBOOK.md) to record external evidence.

Code references: [actions](../src/shared/actions.ts), [output roles](../src/shared/outputRoles.ts), [quick edit](../src/shared/sceneQuickEdit.ts), [template repair](../src/shared/templateRepair.ts), [calendar/timelines](../src/renderer/app/services/automationScheduler.ts), [MIDI output](../src/renderer/app/services/midiOutput.ts), [DMX](../src/main/dmx.ts), [live sources](../src/renderer/app/services/liveSources.ts), [visual effects/LUTs](../src/shared/effects.ts), [audio-reactive input](../src/renderer/app/services/audioReactive.ts), [recording](../src/renderer/app/services/browserRecording.ts), [scene video export](../src/renderer/app/services/sceneVideoExport.ts), [Stream Deck](../integrations/streamdeck/README.md), [slide imports](../src/renderer/app/services/slideImports.ts) and [diagnostics](../src/shared/diagnostics.ts).

## Implementation Progress

This section tracks code already landed against the roadmap. “Partial” means the first usable slice is implemented while the phase's remaining deliverables are still open.

Live Scripture is now implemented separately from physical audio routing: connected-microphone capture, local Whisper/browser transcription, spoken English reference and quotation detection, canonical auto-display, and saved service notes. See the [production-readiness audit](PRODUCTION_READINESS_AUDIT.md) for verification and hardware release gates. Physical/multichannel audio routing remains separate and incomplete.

| Phase | Status | Implemented so far | Remaining work |
|---|---|---|---|
| 1. Core show engine | Partial | SQLite projects, playlists, cues, scenes/layers/elements, output configs/Looks, persisted project and full custom theme settings, stage layouts, macros and named timers, legacy schedule migration, scene undo/redo, durable project-wide undo/redo for playlists, cues, slides, themes, templates, macros, timer definitions, Looks, and stage layouts, bounded shared history for songs/sections, media assets/folders, themes and global output configuration, batch media-import undo, versioned pre-migration database backups, atomic column upgrades, and startup restoration from a pre-migration snapshot when schema initialization fails. | Runtime acceptance review of migration and undo/redo across representative projects and shared-library sizes. |
| 2. Slides, media, worship workflow | Partial | Canvas editing with drag/resize, multi-select, alignment, grouping, duplicate, layer controls, text/media styling, rich-text editing with automatic text fitting, chord display and semitone transposition, configurable stage-only chord guidance, solid fills, editable multi-stop linear/radial gradients, custom CSS fills, cover/contain/tiled image fills, up to four solid/gradient fill overlays with opacity and blend modes, selectable drift/pulse/hue fill animations with adjustable cycle duration and reduced-motion handling, preset and configurable regular-polygon masks in editor/preview/output, brightness/contrast/saturation/hue/blur render filters shared by the editor and output compositor, transitions, reusable templates with linked-slide tracking and selective layout/style propagation, song cue arrangements, automatic lyric and scripture slide sets with line wrapping and section preview, dual-translation scripture cues, named persistent scripture collections with verse/chapter capture, dual-translation snapshots, rename/delete, and collection queueing, live dynamic date/time text, video segment start/end markers, playback speed/loop/audio controls, video and audio scene volume/fade-in/fade-out controls, per-element Program/Music/Voice/Effects audio bus assignment, configurable remaining-time video countdown overlays with selectable position across editor preview, Media Library preview, live and queued media, look-ahead video preloading with per-cue readiness/progress/error status, file-size and decoded-dimension media guidance with estimated average video bitrate and optimization recommendations, console publishing for audience announcements and alerts paired with Media Library images, props text/images, image-backed lower thirds, and per-output Look visibility, selectable plain-text quick editing of text, scripture, overlays, timer labels, media sources and slide titles, plus older-template link repair preserving existing content, manual and cue-level bulk Scene Designer auto-labeling from visible text/media while preserving custom titles, command-palette search across songs/lyrics, cues in all project playlists, and media paths/tags, direct and queued media rendered as scene elements with playback settings, text/JSON/ChordPro/OpenSong/OpenLyrics XML and CCLI SongSelect USR import, media tags and missing-file repair, duplicate-free browser relinking, shared photo/video backgrounds and text geometry, all-visible-layer scene compositing, and stage countdown and elapsed timers, grouped overlay compositions with editable title/body/accent elements, keyboard movement/selection and accessible layer/element controls, slide preview/live/end actions, linked audio play/pause, and basic silent scene video export. | Broader third-party show import formats and PowerPoint fidelity; manual accessibility and native codec acceptance. |
| 3. Outputs and stage display | Partial | Canonical scene preview/live path for slides and media, per-output scene-layer Looks and persistent audio routing/mix controls (output mute, master level, and per-bus levels), per-output session lock that holds the displayed state and media transport while allowing global black/logo/clear override, animated fade-to-black with timed black hold, independently persisted output crop, scale, horizontal/vertical offset and 90° rotation, configurable black edge feathering, adjustable title-safe guides in preview, editable rectangular source-to-target slices with 2×1/2×2 presets, per-output-look preview/program monitors, rendered audience output tiles, stage/timer multiview tile, operator-started multiview for up to four local cameras, camera/screen/network sources routed independently to outputs with full-frame/PiP layouts, and distinct stream/lobby/confidence roles, output-window loading/ready/unresponsive/crash/load-error status, last state-send time, approximate renderer FPS and latest IPC-to-render latency, scene transitions, editable persistent stage layout, stage-only cue notes/messages, next-cue context, service progress/countdown, display reconnect recovery, native fullscreen/assignment and grouped Settings, explicit output-background overrides with a scene reset, paired read-only browser audience/stage output for one selected output, role-filtered live state, live referenced media delivery with byte-range streaming, browser play/pause/seek transport, and selectable transparent alpha/key-fill rendering for browser and desktop output windows, per-output routed-source multiview, full-frame/PiP geometry/opacity/fit/stacking, generated solid/gradient/color-bar/grid sources, and selected-output silent browser recording. | Mesh warping/LED mapping, native key/fill signal routing, 10-bit output and physical projector validation; routed multiview and browser capture are implemented. |
| 4. Automation and remote control | Partial | Persistent ordered macros with nested execution capped at eight levels, saved countdown/elapsed timers, cue/output/stage/timer/delay and media play/pause/stop/seek/mute/unmute actions, cue-specific timed auto-advance with pause/resume and playlist-end stopping, validated OSC UDP macro sends with string/integer/float/boolean arguments, configurable OSC input address mappings for approved cue/output/timer/macro actions, default loopback binding with explicit LAN opt-in, persisted listener settings, press-only triggers and rate limiting, configurable OSC feedback for output title/mode/role/cue changes with a test packet and duplicate-state suppression, named shortcut profiles with editable key bindings and conflict checks, paired web remote with separate operator/stage/monitor tokens, operator-token REST `/api/v1` for state/macros/control/runtime output health, and authenticated WebSocket controls, plus configurable MIDI input mappings, MIDI output, MIDI quarter-frame/full-frame timecode, Art-Net UDP DMX macros, a Stream Deck plugin, persisted calendar and multi-action timelines, and MIDI timeline auto-start/sync, slide/cue action editing/execution, layer visibility, linked audio triggers, and paired operator/stage/monitor workflows with iframe readiness and reconnect. | Real-device validation of MIDI input/output, MIDI timecode, DMX and Stream Deck, plus native LTC/hardware SMPTE, Ableton Link and operator/network failover; slide/cue actions and paired remote workflows are implemented. |
| 5. Production integrations | Partial | Removed the false NDI stub; status and UI now report NDI unavailable until a native adapter is present. The console can preview up to four locally attached cameras after operator consent and route camera/screen/HTTP(S)/generated sources; camera previews do not capture audio. Generated solid/gradient/color-bar/grid sources can react to opt-in audio input amplitude; only bounded RMS amplitude is published to routed outputs, never audio samples. Browser recording and basic silent scene video export are available; streaming destinations remain external. Live Scripture has separate microphone capture; physical audio routing is not implemented. | Native NDI sender/receiver, SDI/Syphon/Spout, OBS/RTMP/Resi, physical/multichannel audio routing, LED mapping, supported 10-bit output, and physical hardware verification; generated and audio-reactive sources, basic parameter animation, ordered effects, media 3D LUTs, browser capture and silent scene video export are implemented. |
| 6. Imports and collaboration | Partial | Folder-based portable project bundle import/export with project theme and named timer definitions, copied local media, folder hierarchy and missing-file manifest; ordered plain-text and printable PDF rundowns with cue notes, slide text, scripture references, and media filenames; designed-slide PDF export through the canonical scene renderer; text, JSON, ChordPro, CCLI SongSelect USR, OpenSong, and OpenLyrics XML lyric import; PDF raster slide import and basic editable PowerPoint `.pptx` text/embedded images. | Broader PowerPoint fidelity and third-party show imports, audio-inclusive/advanced rendered export, sync revisions/conflict handling, localization, and licensed service integrations; basic silent scene video export is implemented. |

Hardware SDKs, account credentials, API approvals, and licensing requirements remain explicit integration dependencies; unsupported capabilities report their unavailable state instead of claiming they are active. The current NDI control is intentionally disabled because this workspace has no NDI SDK adapter or validated receiver path.

## Reference Feature Inventory

### ProPresenter

- Slide/song arrangements, playlists/templates, themes, quick search/edit, and reflow editing.
- Object-based slide design: text, shapes, images, videos, masks, effects, fills, props, and slide actions.
- Timers, clocks, dynamic text, media markers, timeline playback, calendar scheduling, and macros.
- Audience, stage, operator, announcement, stream, and lobby outputs; per-output Looks and live previews.
- Stage layouts, current/next text, and stage messages.
- Multi-screen, edge blending, alpha/key-fill, SDI, NDI, Syphon, and video inputs.
- MIDI, DMX, timecode, Stream Deck, API, and Network Link redundancy.
- Planning Center, MultiTracks, SongSelect/CCLI reporting, Resi streaming, and a content library.

### Resolume

- Clip decks, layers, groups, compositions, autopilot, notes, and keyboard shortcuts.
- Video, stills, live/camera inputs, generated sources, transforms, effects, blend modes, and LUTs.
- Parameter animation, envelopes, BPM/audio-reactive behavior, and Ableton Link.
- Advanced output: multiple screens, slices, routing, input maps, output transforms, edge blending, LED/pixel workflows, and 10-bit color.
- NDI input/output with alpha, Syphon/Spout, recording, rendering, and streaming/OBS workflows.
- MIDI, DMX, OSC, SMPTE/timecode, REST/WebSocket API, and device/DJ sync.

### FreeShow

- Projects, shows, groups, song arrangements, templates, rich-text editing, chords, and Bible lookup.
- Timers/countdowns, autoplay, transitions, animations, overlays, output-layer control, and output locking.
- Images, video, audio, microphones, YouTube/Vimeo, camera/screen capture, and recording.
- Multiple outputs, NDI, livestream support, stage display, web output, and mobile remote control.
- MIDI actions, calendar, cloud sync, CCLI reporting, and localization.
- Import from text, ChordPro, PDF, PowerPoint, ProPresenter, EasyWorship, VideoPsalm, OpenLP, OpenSong, and similar formats; export to text, PDF, and project formats.

## Current-State Assessment

Already present:

- Durable show projects, playlists, cues, scene/layer/element persistence, legacy schedule migration, saved stage timers, and portable project bundles.
- Bundle export remaps only known media path fields, writes to a temporary directory before an atomic rename, and validates a bounded manifest schema while rejecting symlinked or escaping asset paths on import.
- Existing SQLite databases receive a consistent pre-migration backup before schema upgrades; column additions run in one transaction, and failed startup migrations restore from the named backup, validate it with SQLite `quick_check`, and stop startup with a recovery error. Newer-than-supported schema versions are left untouched.
- Upgrade snapshots are named `worshipresenter.pre-migration-vN-to-v8-<timestamp>.db` beside the active database in Electron's user-data folder.
- Project history stores bounded before/after snapshots in SQLite and commits each tracked edit with its history entry. Scene Designer exposes separate saved-project undo/redo controls; they are disabled when the open saved slide has unsaved edits. Undo restores project-owned data while preserving the live runtime state of timers. A separate bounded shared-history journal tracks song and section edits, media asset edits/imports, folder creation, theme creation, and global output configuration. Media-file imports are one history action, and song files import in batches of up to 100 as one undo action per batch. Settings provides shared undo/redo controls and refreshes the song, custom-theme and output state after restoration. The before and after snapshots for each shared-history action are each limited to 20 MiB; the journal retains up to 30 actions / 60 MiB. Project Looks and stage layouts remain in project history. An output configuration cannot be removed by undo once a project Look or stage layout references it.
- Shared history uses dedicated SQLite tables added in schema version 6; project automation uses schema version 8. Existing databases receive the app's pre-migration backup before upgrades. Legacy history snapshots without automation preserve current schedules.
- Project text rundown export follows playlist and cue order, includes notes and text/scripture content from saved slide layers, labels image/video/audio by filename, and writes to the chosen path using a temporary sibling file followed by an atomic rename.
- PDF rundown export prints the same escaped, plain-text rundown through a hidden sandboxed Electron window with A4 layout, then atomically replaces the selected output path. Designed slides use the separate slide PDF export.
- Slide PDF export renders up to 200 saved scenes in playlist/cue/slide order through the existing SceneRenderer as 16:9 pages. Images, backgrounds, shapes, and text use their slide styling; video/audio elements use a poster image when present or a filename placeholder. The export waits for local image decoding, enforces a 100 MB scene-data ceiling, and writes through an atomic rename.
- A canvas slide editor with reusable templates, undo/redo, song arrangements, Bible lookup, and chord-aware text/ChordPro/OpenSong/OpenLyrics XML import.
- The legacy song editor supports rich-text formatting, automatic font fitting, chord visibility, and semitone transposition. Song and Scripture share percentage text geometry and photo/video backgrounds; custom style templates persist their full settings in SQLite and browser IndexedDB. Scripture collections are stored in SQLite and retain verse text and translation labels even if an imported Bible pack later changes.
- Song import supports text, JSON, ChordPro, CCLI SongSelect USR, OpenSong XML and namespace-qualified OpenLyrics XML files. XML import reads grouped titles/authors, verse codes, line breaks, and inline chord markers; a malformed file no longer prevents other selected files from importing.
- Stage Looks can independently show a transposed chord sequence from the active song section; chord guidance is delivered only to the stage display and can be enabled in the stage layout settings.
- Song and scripture cues generate ordered, editable slide scenes; lyric slides preserve arrangement sections, scripture slides show the reference separately, and older queued cues generate slides the first time they are previewed.
- Generated lyric and scripture slide scenes receive labels from their cue and section names; Scene Designer can also derive manual or cue-level bulk slide titles from visible text or media filenames, preserving existing custom titles.
- Direct media preview/live and queued media cues use canonical image/video/audio scene elements, so per-output crop, slices, transforms, and layer Looks apply to media too.
- Per-output compositor toggles now route canonical scene backgrounds, media, slide text, and overlay elements using their semantic output layers; initial Looks retain background/media/slide-content visibility.
- Multiple output windows, per-output Looks, stage display layout, cue notes/messages, timer/macro actions, and display recovery. Native assignment uses full window bounds and a primary-fullscreen fallback; browser preview opens output tabs instead of physical monitors. Settings groups display, routing, canvas, stage, branding and workspace controls; native resolution hints account for scale factors.
- Per-output image mapping supports independent crop, scale, horizontal/vertical offset and quarter-turn rotation, saved with each output Look.
- The console's preview/program monitors use their matching output Looks; the output matrix renders the latest scene for each audience output and reports whether its window is connected.
- Title-safe guide margins are configurable per output and appear in the console preview without contaminating the live audience image.
- Per-output edge feather controls apply a configurable black gradient on each edge for basic projector overlap blending.
- The output matrix includes a compact stage display monitor with current/next content, notes, messages, clock, and live timer value when a stage output is configured.
- The output matrix includes a local camera multiview tile (up to four cameras). Camera enumeration is read-only; video access starts only after the operator clicks Start preview, captures video without audio, and stops when the operator stops it or closes Console. Previewing alone does not route video; explicit routing independently sends a selected camera, screen or HTTP(S) source to an output.
- Operators can lock each output from the output matrix; content and media transport updates wait in the cached output state until unlock. Global black, logo, and clear controls remain available, and the lock is session-only.
- Fade to Black animates over 800 ms on audience and stage outputs, then holds black until the operator clears the override.
- Output windows report renderer load failures, process crashes, and unresponsive states; the matrix shows the age of the last state update, approximate renderer FPS, and IPC-to-React-render latency. FPS is sampled from `requestAnimationFrame`, so it describes renderer cadence rather than confirmed physical display scanout.
- Per-output slice mapping routes configurable source rectangles into target rectangles; 2×1 and 2×2 layouts can be edited or cleared without changing the scene itself.
- Paired operator/stage/monitor web remotes, a token-protected local API v1, and named shortcut profiles with recordable key bindings. The remote UI covers core cue/output controls and current/next/notes/messages; operator preview/playlist selection, stage timer display and a monitor multiview/health UI remain open.
- The operator-token REST API exposes `GET /api/v1/status` (alias `/api/v1/state`), `GET /api/v1/macros`, `GET /api/v1/outputs` (alias `/api/v1/outputs/health`) for output status, display assignments and renderer performance, and `POST /api/v1/control` for approved actions (including timer start/stop). Use `Authorization: Bearer <operator-token>`; WebSocket pairing uses separate operator/stage/monitor tokens.
- Saved macros can control HTML media on output windows with play, pause, stop, seek, mute, and unmute actions; seek input is bounded to 24 hours.
- Macro actions can send one OSC 1.0 UDP message to a configured host and port with an OSC address and optional string, 32-bit integer, float, or boolean argument. The operator window validates destinations and reports send/validation failures; UDP send completion does not confirm receiver processing.
- Optional OSC feedback sends `/output/<id>/title` (string), `/mode` (string: `live`, `black`, `logo`, or `fade-to-black`), `/role` (string), and `/cue` (integer, zero when no cue is active) beneath a configurable address prefix. It sends on output-state changes, deduplicates unchanged status, and provides a `/test` message; it is disabled by default.
- Cue autoplay stores an optional 1–3600 second delay in the existing cue content JSON. It starts only after a cue is live, preserves remaining time while presentation is paused, takes the next cue live, and stops at the playlist end. It remains off for existing and newly created cues unless configured.
- Named countdown/elapsed timers saved per project, restored when reopening the project, shown on stage outputs, and included in project bundles.
- Media tags, missing-file detection/relinking, and image/video slide playback. Browser media import/relink uses IndexedDB and a 25 MB per-file limit; relink preserves the existing ID, name, folder and tags. Shared URL handling supports Windows/UNC paths, file URLs, reserved characters and UTF-8 names across editor, output, project bundles and sync.
- Media Library playback guidance uses file size, decoded image/video dimensions, and a rough video average-bitrate estimate to flag oversized assets and suggest resolution/encoding choices while retaining the source master.
- Console production controls publish announcement banners, props text or an image from the Media Library, image-backed lower thirds, and alerts to audience outputs. Per-output Looks control which overlay layers appear, and overlay updates preserve the active scene and media state; stage outputs remain isolated.
- Announcement and alert banners can each pair their text with an image selected from the Media Library; each image follows the matching per-output Look visibility setting and can be cleared independently.
- The console can select and quick-edit text, scripture, overlay text, timer labels, image/video/audio sources and the slide title while retaining element styling. Browser quick edits persist when the scene is a saved browser draft; legacy console overlays are isolated from designed scene rendering.
- Ctrl+K searches commands plus songs and lyrics, cues across the project's playlists, and media names, paths, and tags; selecting a result opens it in the appropriate editor, preview, or media workflow.
- Scene and shape backgrounds accept CSS gradients; slide objects support circle, ellipse, diamond, hexagon, rounded, and regular-polygon masks in both editor preview and output rendering. Polygon side count, rotation, and inset are clamped and saved with the scene. Slide Designer composites all visible layers in browser/native preview and live output; browser-only drafts can be saved and reopened without an Electron project.
- Shape fills include solid colors, editable multi-stop linear/radial gradients with adjustable stop positions and linear angle, cover/contain/tiled image fills, and custom CSS. Add up to four solid or gradient overlay layers with individual opacity and blend modes, plus drift, pulse, or hue-cycle animation with an adjustable 2–60 second duration. Reduced-motion preferences suppress animated fills. Legacy fill strings remain supported, and missing image fills show a configurable fallback color.
- Visual scene elements support quick brightness/contrast/saturation/hue/blur filters plus an ordered chain (up to 12 repeatable brightness, contrast, saturation, hue, blur, grayscale, sepia, invert and opacity steps). Image/video elements also accept 3D `.cube` LUTs (2–33) with strength and trilinear interpolation; native file URLs are read through a bounded local media bridge for canvas-safe blobs. LUTs run before quick/ordered filters; remote media must permit CORS. LUT processing is capped at 1280×720 for stills and 960×540 at 24 fps for video; unsupported/tainted media falls back to original with a status indicator. Scene video export applies the same media LUTs and ordered filters.
- Text scene elements update `{{clock}}`, `{{date}}` and `{{datetime}}` tokens live in editor preview and outputs.
- BiblePicker dual-translation selections are retained when scripture is queued, so both translations appear in the generated scripture slide set.
- Video elements can seek to saved start/end markers, loop only that range, set playback speed/volume, fade in and out, mute/unmute, route embedded audio to a mixer bus, and display the remaining playback time in a selectable corner. The countdown accounts for clip markers and playback speed; settings carry through Media Library preview, live, and queued playback.
- Audio scene elements can loop or play once, set volume and mute, and fade in/out in the scene renderer; audio elements remain independently addressable by output media transport macros.
- Scene audio can be assigned to Program, Music, Voice, or Effects buses. Each output Look persists an audio enable toggle, master level, and per-bus levels; operator monitors and stage views stay silent while output windows apply their own mix.
- Template-linked scenes store their template association in scene metadata; operators can review linked slides and selectively apply layout/style updates while retaining per-slide text and media. Slide Designer also offers guided repair for older unlinked or broken links, matching by template key/name/type while retaining existing content and unmatched elements. Project bundle import remaps template links to the imported project's template IDs.
- The operator preloads up to four upcoming video sources across the next four playlist cues and shows each video cue's buffered percentage, ready state, or load error in the service list.
- MIDI input mappings and output, native Art-Net DMX, a packaged Stream Deck SDK 2 plugin, and persisted calendar/ordered macro timelines with MIDI timecode auto-start/sync are implemented. Real MIDI/DMX/Stream Deck devices and SDKs remain unverified.
- PDF import rasterizes pages as slide images; `.pptx` import supports basic editable text and embedded images (legacy `.ppt`, transitions, animations, charts and embedded media are unsupported). Settings → About exports privacy-bounded diagnostics; raw errors, audio, transcripts, tokens, project names and media paths are excluded.

Missing or incomplete (see the delivery checklist for priorities):

- Richer composable overlays beyond grouped overlay composition and slide/cue actions; physical/OS acceptance for live workflows remains separate.
- Mesh warping; native key/fill signal routing and supported 10-bit output; LED mapping; physical display/output validation. Routed multiview and full/PiP composition are implemented.
- Native NDI sender/receiver and SDI/Syphon/Spout; physical/multichannel audio routing (Live Scripture and opt-in reactive amplitude capture are separate); OBS/RTMP/Resi and audio-inclusive/advanced rendered export. Browser capture, basic silent rendered video, generated/reactive sources, ordered effects, media LUTs and basic parameter animation are implemented.
- Real-device validation of MIDI input/output and MIDI timecode, Art-Net receivers and Stream Deck Desktop/physical keys; native LTC/hardware SMPTE, Ableton Link and operator/network failover. Additional API endpoints beyond the implemented local state/macros/control/output-health surface are not provided.
- Broader PowerPoint fidelity and third-party show imports (not the existing lyric/Bible import formats), cloud revisions/conflict resolution/media sync, localization and licensed service integrations.

> Note: NDI is reported unavailable because no native SDK adapter is present; no NDI output is claimed as functional.

> Compatibility note: Scenes created before template dependency tracking have no recorded template association. Slide Designer’s guided repair can match a template by key/name/type and preserve existing content and unmatched elements; older scenes are not automatically linked.

## Phase 1 — Core Show Engine

### Deliverables

- Introduce persisted `Project`, `Playlist`, `Cue`, `Slide`, `Layer`, `Element`, `Theme`, `Look`, `Output`, `StageLayout`, `Timer`, `Macro`, and `Action` entities.
- Replace `currentSlide` / `liveSlide` string state with a scene snapshot containing ordered layers and typed elements.
- Support text, scripture, image, video, shape, timer, audio, and overlay elements.
- Support song groups and arrangements: verse, chorus, bridge, tag, and intro; allow repeated/reordered sections per playlist cue.
- Turn the existing schedule into reusable playlists/show templates with notes, cue labels, progress, and current/next state.
- Add undo/redo for complete scene edits, not only slide-title changes.
- Store output configuration, Looks, themes, and project state in SQLite rather than only Zustand/local storage.

### Public interfaces

- Versioned `PresentationScene` payload sent to every output.
- Versioned project-bundle format containing project JSON, media manifest, theme assets, and compatibility metadata.
- A migration path from existing songs, schedules, themes, and media assets.

### Acceptance criteria

- Existing local data migrates without losing songs, Bible references, schedules, or media paths.
- A saved project can be reopened with its playlist, cues, theme, and output configuration intact.
- Every output receives the same canonical scene and applies its own Look locally.

## Phase 2 — Slides, Media, and Worship Workflow

### Deliverables

- Create a canvas-based slide editor with drag, resize, align, lock, group, reorder, duplicate, and hide operations.
- Add foreground/background media, custom text styling, gradients, fills, masks, opacity, crop, transforms, and transitions.
- Add reusable slide/theme templates, props/overlays, announcements, lower thirds, alerts, and logo/black/clear controls.
- Add quick edit, global search, reflow text editing, auto-labeling, Bible formatting, scripture collections, and dual-language scripture slides.
- Add chord parsing/display, chord transposition, stage-only chord visibility, and lyric arrangements.
- Implement countdown, elapsed, clock, video countdown, and dynamic-text timers.
- Add audio tracks and slide-linked audio actions with volume, loop, fade, transport, and basic routing.
- Add media metadata, thumbnails, tags, folders, missing-file repair, preload status, and optimized-media warnings.

### Acceptance criteria

- A user can create song, scripture, announcement, and sermon content, arrange it in one playlist, preview it, and take it live without recreating slides.
- Template updates can be selectively applied to dependent slides.
- The renderer keeps video and text synchronized during normal cue changes.

## Phase 3 — Outputs, Stage Display, and Live-Production Rendering

### Deliverables

- Build a centralized output compositor driven by the canonical scene model.
- Define output types: audience, stage, livestream, lobby/announcement, confidence, alpha/key-fill, and browser/remote output.
- Add per-output Looks controlling visible layers, background treatment, theme overrides, crop, safe areas, resolution, and aspect ratio.
- Add a configurable stage-display editor with current/next cue, lyric/chord view, clock/timers, notes, service progress, and stage messages.
- Add true multiview: preview, program, stage, input, timer, and output-health tiles.
- Add output locking, panic black, clear, logo, fade-to-black, output disable/enable, and recovery after display reconnects.
- Add output mapping: display assignment, slices, crop, warp, edge blend, and routed layers for projector/LED-wall use.
- Add browser-compatible live output and selected-output screen capture/recording.

### Acceptance criteria

- One project can run audience, stage, stream, and lobby outputs simultaneously with distinct Looks and layer visibility.
- Stage-only messages and chord information never appear on audience output.
- A disconnected display recovers without restarting the operator app.

## Phase 4 — Automation, Remote Control, and Device Protocols

### Deliverables

- Add slide actions, cue actions, media markers, autoplay, playback markers, timelines, calendar scheduling, and reusable macros.
- Define a macro action catalog: cue navigation, layer visibility, output action, media transport, timer control, stage message, device command, and nested macro execution.
- Replace generic WebSocket mirroring with authenticated, versioned control sessions and role-based permissions.
- Build responsive web remotes:
  - Operator remote: preview/live, next/previous, playlist navigation, and output actions.
  - Stage remote: notes, current/next, timers, and messages.
  - Read-only monitor: multiview and output health.
- Add configurable keyboard shortcuts and mapping profiles.
- Implement OSC UDP output for macro actions, then MIDI input/output, Stream Deck, DMX, LTC/SMPTE timecode, and Ableton Link.
- Receive exact-address OSC button messages through an opt-in UDP listener and map them to approved cue, output, timer, or saved-macro actions.
- Expose documented local REST and WebSocket APIs for cue control, state queries, macros, timers, and output health.

### Security defaults

- Remote control is disabled by default.
- Operator, stage, and monitor clients receive separate pairing tokens; REST control accepts only the operator token.
- The server binds to localhost unless the operator explicitly enables LAN access.
- Role permissions prevent stage or monitor clients from taking content live.
- OSC input is disabled by default and binds to loopback unless the operator explicitly enables LAN input; UDP messages have no authentication, so only configured addresses trigger actions.
- OSC feedback is disabled by default and sends only to the explicitly configured receiver host and port.
- LAN remote currently uses unencrypted HTTP/WebSocket and is labeled for trusted networks only.

### Acceptance criteria

- A paired operator remote can safely control preview, program, cue navigation, and approved output actions.
- Unauthenticated or read-only clients cannot take content live.
- A macro can coordinate slide, timer, media, and device actions in deterministic order.
- OSC input only triggers actions for explicitly configured addresses, binds to loopback by default, and ignores button-release values.
- OSC feedback sends current output state using the documented address suffixes and sends no packets while disabled.
- Cue autoplay advances after its configured delay, preserves the remaining delay across presentation pause/resume, cancels when the live cue changes, and stops at the end of the playlist.

## Phase 5 — Production Integrations and Connectivity

### Deliverables

- Replace the current NDI stub with a native NDI sender/receiver adapter providing discovery, named outputs, alpha where available, sender health, frame-rate monitoring, and fallback errors.
- Add video/camera inputs through a source-provider interface; initially support local cameras, window/screen capture, NDI, and compatible capture hardware.
- Add platform adapters for SDI/Blackmagic and Syphon/Spout where supported.
- Add streaming output profiles for OBS and RTMP/Resi-style destinations.
- Add recording and rendered-video export jobs.
- Add color/LUT support, blend modes, parameter animation, BPM/audio-reactive animation, and effect chains.
- Add advanced Resolume-style output transformations only after the core output compositor is stable.

### Acceptance criteria

- NDI is verified with a real external receiver, not merely a UI toggle.
- Unavailable native hardware is reported clearly and does not interrupt local display output.
- A selected input can be combined with slide graphics and routed independently to stream and audience outputs.

## Phase 6 — Imports, Collaboration, and Service Integrations

### Deliverables

- Implement import/export in this order:
  1. Plain text and ChordPro.
  2. PDF and PowerPoint-as-slide-images.
  3. FreeShow project/show formats.
  4. ProPresenter and EasyWorship migration where format support and licensing permit.
  5. OpenLP, OpenSong, and VideoPsalm.
- Export projects as portable bundles, PDF, text, and rendered media.
- Add opt-in cloud sync with local-first storage, revision history, conflict handling, backups, and media-manifest synchronization.
- Add language/localization infrastructure and translation-ready song/Bible presentation.
- Add integrations behind adapters: Planning Center, SongSelect/CCLI reporting, MultiTracks, and media/content providers. Ship only after API access and licensing are approved.

### Acceptance criteria

- Import reports unsupported content explicitly rather than silently discarding it.
- A portable project bundle can be opened on another offline machine with its included media.
- Conflicting cloud edits preserve both versions until an operator resolves the conflict.

## Cross-Cutting Quality Requirements

- Keep presenting functional without internet access.
- Preload upcoming media and surface performance warnings before a cue becomes live.
- Use database migrations with backups and rollback-safe schema changes.
- Test scene serialization, data migrations, action execution, timer accuracy, playlist sequencing, output routing, permission enforcement, and missing-media recovery.
- Add end-to-end tests for a full service: remote pairing, song arrangement, scripture, timer, stage message, media cue, multiview, and panic black.
- Test real hardware integrations with capability detection and mocks in automated tests.

## Delivery Order

1. Core show engine and persistent project model.
2. Slide editor, playlists, arrangements, themes, timers, and props.
3. Multi-output compositor, Looks, stage display, and multiview.
4. Actions, macros, remote control, REST/WebSocket API, and MIDI.
5. Real NDI, inputs, recording, and stream integrations.
6. Advanced mapping, effects, DMX, and timecode.
7. Imports, cloud sync, Planning Center, SongSelect, and MultiTracks.

This sequencing makes the first releases useful for weekly worship services while retaining stable interfaces for high-risk native hardware and commercial integrations.
