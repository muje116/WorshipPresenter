# WorshipPresenter production-readiness audit

Audit date: 2026-12-16. Scope: the assigned implementation branch, existing Electron/React/SQLite application, and the requested Live Scripture, instant search, multi-verse presentation, and display-routing workflows. This document distinguishes implemented behavior, verification, and external release blockers. It does not claim that untested hardware or licensed integrations are production-ready.

## Executive assessment

- The application has a usable core: projects/playlists/cues, scene editing, output Looks, stage layouts, scripture and song workflows, media, undo/redo, paired remotes, and OSC/MIDI input controls. See the [feature-parity roadmap](FEATURE_PARITY_IMPLEMENTATION_PLAN.md) for the complete inventory.
- The explicit Live Scripture feature is implemented: connected-microphone capture in desktop local mode, real-time interim/final transcription, English spoken references and distinctive quotations, conservative automatic display, manual preview/send/queue, service notes, session history, and export.
- The desktop defaults to private local Whisper. The browser preview defaults to browser speech and explicitly discloses that its provider may receive audio. KJV is bundled so verse lookup works without a network connection.
- The production npm dependency audit is clean. Remaining moderate advisories are in development-only Electron packaging dependencies; their compatibility constraints are documented below.
- Physical microphone, native output/hardware, model download, and OS installer acceptance require a real desktop environment. Automated tests and the browser smoke test are not substitutes for those checks.

## Completed in this change

| Area | Implemented behavior |
| --- | --- |
| Capture | Operator-only microphone permission; selectable input for local capture; default system microphone for browser recognition; live meter; disconnect/denied-device handling; stop releases tracks. |
| Transcription | Local loopback Whisper with 16 kHz PCM, overlapping-window transcript assembly, interim/final updates, retry and model status; browser recognition fallback with interim flush and reconnect. |
| Recognition | English aliases, spoken chapter/verse numbers, ranges, numbered books, and distinctive quotations. Explicit references can auto-display; ambiguous or weak quotations require approval. |
| Presentation | Detected scripture and BiblePicker clicks use the canonical scene/output flow, including output Looks, stage text, active output routing, and pause/black/logo handling. Verse search filters as you type; checkboxes, Ctrl/⌘, and Shift select passages; a click sends live by default with an explicit opt-out. |
| Song search | Library search filters title, artist, and lyrics instantly and shows a zero-results state. |
| Display routing | Native display assignment, configured output reuse, fullscreen/window controls, persisted geometry, dynamic output Looks, and output-ready state replay are implemented. Browser preview opens output tabs and cannot assign physical monitors. |
| Notes | Deterministic extractive notes, editable operator notes, SQLite project-scoped sessions/history, browser local-storage fallback, and Markdown/text/JSON export. No audio is persisted. |
| Offline data | KJV: 31,102 verses across 66 books, bundled and repaired on startup. Bible download/import invalidates matcher caches. Fixed a Bible download SQL placeholder mismatch and the chapter-array catalog parser; downloads are catalog-allowlisted, size/time bounded, and deduplicated. |
| Packaging/privacy | Tightened CSP, packaged local speech scripts, macOS microphone/camera usage descriptions and entitlements, and an explicit in-app local engine installer. |
| Verification | TypeScript, Jest, database integration, catalog format tests, speech service tests, renderer workflow tests, and Python syntax checks. |

## Existing implemented vs. remaining

| Existing feature area | Status | Remaining or release gate |
| --- | --- | --- |
| Projects, playlists, cues, scenes, themes, Looks, stage layouts, undo/redo | Implemented core; migration backups and history exist | Acceptance against representative large/legacy projects and all supported OSes. |
| Slides, lyrics, scripture, media, overlays, templates | Implemented core workflows | Rich multi-element overlay composition, additional import formats, older-scene template repair, and wider quick edit coverage. |
| Output compositor, stage, browser output, display reconnect | Implemented core; NDI explicitly unavailable | Routed sources and multiview, dedicated stream/lobby/confidence roles, mesh warp/edge blend, native NDI/SDI/Syphon/Spout, 10-bit and physical output health. |
| Automation, remotes, OSC, MIDI input | Implemented core and opt-in controls | MIDI hardware acceptance, MIDI output, DMX, Stream Deck, timecode/Link, multi-action timelines, calendar scheduling, API expansion and failover. |
| Imports, exports, integrations | Project bundles/text/slides-PDF, OSIS/XML/EasyWorship Bible imports and remote API implemented | PDF/PowerPoint and third-party show imports, rendered-video export, cloud revisions/conflict resolution, localization, and licensed integrations. |
| Live Scripture | Implemented and unit/integration-tested | Real hardware/OS permission and ASR quality acceptance; optional non-English reference/quote matching; optional speaker diarization or AI summarization are not implemented. |

## Prioritized production plan

1. **Release gate — core and privacy (P0):** Run the desktop E2E suite on Windows, macOS and Linux; verify connected USB/Bluetooth microphones, disconnect/reconnect, permission denial, local engine installation, offline operation after setup, and that no audio files are written. Verify that auto-display is held while paused and that ambiguous quotations require approval.
2. **Release gate — data and outputs (P0):** Test migrations and undo/redo with representative legacy databases; verify default KJV seeding, Bible import formats, notes history/export, project switching, output routing/Looks, stage isolation, and display reconnect. Sign/notarize platform installers and validate clean installs and upgrades.
3. **Reliability and accessibility (P1):** Add real-browser/desktop speech fixtures, long-session and memory tests, microphone-device reconnection coverage, accessibility and responsive checks, and crash/diagnostic collection that excludes raw audio/transcripts by default.
4. **Packaging dependency hygiene (P1):** Monitor `electron-builder`’s pinned `@electron/asar` 3.x and `electron-winstaller` → `temp` → `rimraf` 2.x → `glob` 7 chain. Modern glob is not a drop-in override for their callback-based APIs. A compatible upstream release or maintained replacement should be adopted before claiming zero full-toolchain advisories.
5. **Roadmap expansion (P2):** Prioritize native output adapters and dedicated stream/lobby/confidence roles, then hardware protocols and import/export integrations. Require vendor SDKs, devices, licenses and OS-specific acceptance for each; do not mark unavailable features as supported.

## Verification and known constraints

- `npm run typecheck`: passes.
- `npm test -- --runInBand`: passes; 20 suites / 75 tests, including real SQLite seeding/repair/notes and Bible search, catalog security, mocked microphone/browser service behavior, verse/song filtering and selection, output state replay, and mocked native display assignment.
- `npm run build`: passes; generated `dist` output is not part of this change and is rebuilt by `npm start`/`npm run preview`.
- `python -m py_compile scripts/whisper_server.py`: passes. The multilingual Whisper `base` model/dependencies are not downloaded in this sandbox; Python 3.10+ and internet are required for first setup. `WORSHIP_WHISPER_MODEL` can select a larger model.
- `npm audit --omit=dev`: 0 vulnerabilities. Full audit: 10 moderate, 0 low/high/critical; all remaining entries are development-only Electron packaging dependencies. The baseline full audit was 52 (2 low/30 moderate/17 high/3 critical); baseline production was 2 (1 high/1 moderate).
- `npm run test:browser`: passed in headless Chromium (KJV reference and quotation, preview/live, notes/history, a 390 px responsive layout, instant verse/song filtering, multi-selection, and browser output routing). It can start the browser preview itself; a physical microphone is not used by this smoke test.
- `npm run test:e2e`: attempted; all five existing Electron tests were blocked before launch because the Electron binary download failed (`fetch failed`) in this sandbox. Physical microphone/OS permission and native output acceptance remain unverified.
- KJV source: [thiagobodruk/bible](https://github.com/thiagobodruk/bible), MIT dataset license (included under `assets/bibles/LICENSE.txt`). The KJV is a public-domain candidate in the United States; rights and publisher permissions for other translations/jurisdictions must be checked independently.
