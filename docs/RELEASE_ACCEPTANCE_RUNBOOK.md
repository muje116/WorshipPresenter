# Release acceptance runbook

Date: 2026-12-16. Use this checklist to close the remaining P0/P1 gates in the [feature-parity roadmap](FEATURE_PARITY_IMPLEMENTATION_PLAN.md). Automated evidence is listed in the [production-readiness audit](PRODUCTION_READINESS_AUDIT.md); it is not a substitute for physical devices, operating-system permissions, signing identities, or a clean second machine.

## Automated baseline

Run from the repository root with Node 22.12+ and npm 10+:

```bash
npm install
npm run check
npm run build
npm run test:browser
npm run test:e2e
python -m unittest discover -s tests -p test_whisper_server.py
npm run streamdeck:package
npm audit --omit=dev
npm audit
```

`npm run test:browser` starts a local preview if needed. For a preinstalled Chromium binary, set `CHROMIUM_PATH`; on Linux, `LD_LIBRARY_PATH` may be needed if Chromium libraries are not system-installed. `npm run test:e2e` requires a working Electron binary download or a locally installed Electron runtime. In the Arena sandbox the download failed with `TypeError: fetch failed`; all five Electron tests were blocked before launch. Do not record them as passed on that basis.

## Evidence record

For each row, record: tester, date, OS/version, app build/commit, device/driver/firmware, result, and links to sanitized logs/screenshots. Do not attach audio, raw transcripts, remote tokens, project names, media paths or credentials. Use **Settings → About → Export diagnostics** for privacy-bounded diagnostics.

| OS | Build/commit | Tester/date | Clean install | Upgrade | Full service | Result/links |
| --- | --- | --- | --- | --- | --- | --- |
| Windows | | | | | | |
| macOS | | | | | | |
| Linux | | | | | | |

## P0: data and clean-machine recovery

- [ ] On each OS, copy a representative legacy database and a large database (at least 1,000 songs, 500 cues and 100 media references); open, upgrade, undo/redo and reopen. Verify a pre-migration backup exists and restore it after an intentionally failed migration.
- [ ] On a clean second machine with networking disabled, import a portable bundle containing local media, missing references, slide/template/cue actions and macros. Verify action IDs, theme, Looks, stage layouts, timers and media folders; relink missing media without duplicate assets.
- [ ] Export to a writable and read-only destination; interrupt an export and verify no partial final folder remains. The automated suite covers an 8 MiB asset, duplicate missing references and simulated interruption, but not a second physical machine.
- [ ] Run a complete service: song arrangement → scripture → media cue → timer → stage message → routed input → panic black → clear → end live. Verify no stale slide, stage notes or media returns after End Live; Go Live must recover from standby.

## P0: physical outputs and speech

- [ ] Connect at least two physical displays. Verify fullscreen assignment, reconnect without restart, resolution/overscan, stage/confidence privacy, audience Looks and routed-source geometry/opacity/stacking.
- [ ] Verify output lock, black, fade-to-black, logo, clear and End Live on physical displays. Confirm stage-only notes/messages/chords never appear on audience/monitor roles.
- [ ] On Windows/macOS/Linux, test a USB and Bluetooth microphone: permission grant/denial, disconnect/reconnect, device selection, meter and transcript. Verify stop releases the device and no audio files are written.
- [ ] Install local Whisper once, then disconnect networking and transcribe a known English passage. Record model, CPU/GPU mode, word error/recognition quality, latency and recovery from CUDA errors. The multilingual `base` model is not downloaded in this sandbox.
- [ ] Confirm the bundled KJV remains available offline and that ambiguous quotations require approval; pause must hold auto-display.

## P0: paired remote and trusted LAN

- [ ] Enable remote control explicitly; verify loopback default, separate operator/stage/monitor tokens, invalid-token rejection and the trusted-LAN warning. LAN HTTP/WebSocket is unencrypted; use a trusted network only.
- [ ] On a second device, select a playlist/cue from the operator remote, take preview live, show a stage timer/message, and inspect monitor multiview/health. Verify monitor cannot control cues or view stage-only data.
- [ ] Disconnect/reconnect Wi-Fi and restart the operator; verify remote reconnect and iframe pairing recovery. Automated Chromium coverage uses a local server and forced socket close, not physical LAN interruption.

## P0: installers, dependencies and licensing

- [ ] Build and sign/notarize installers where required; validate clean install and upgrade on each OS. Record signing identity and installer hashes outside this repository.
- [ ] Review `npm audit --omit=dev` and full audit. Current production result: 0 vulnerabilities. Full audit: 10 moderate, 0 high/critical, all in development-only Electron packaging dependencies. Do not override old callback-based `glob`/`rimraf` APIs blindly; use a compatible upstream release or maintained replacement.
- [ ] Confirm third-party Bible/lyric/media rights and redistribution permissions; KJV is a public-domain candidate in the US, but other translations/jurisdictions require independent review. Confirm vendor SDK/API licenses before enabling NDI/SDI/Syphon/Spout, Planning Center, SongSelect/CCLI, MultiTracks or streaming integrations.

## P1: devices, reliability and accessibility

- [ ] Validate MIDI input/output and quarter-frame/full-frame timecode (24/25/29.97 drop-frame/30 fps), Art-Net receiver/channel state, and Stream Deck Desktop/physical keys. Record device model, firmware and SDK/plugin version.
- [ ] Run a four-hour service rehearsal. Proposed budgets (not yet measured): approximately 60 FPS on a representative output, p95 renderer latency below 100 ms, and no unbounded memory growth (>20% above warmed baseline). Record renderer health, CPU/RAM, crash/recovery and output reconnect behavior.
- [ ] Run keyboard-only and screen-reader sessions for first-time setup, scripture copy, song editing, slide actions and live recovery. Automated Chromium checks cover 390 px navigation and labeled/focusable slide controls; manual contrast and screen-reader acceptance remain open.
- [ ] Test browser recording with the real sharing prompt and selected output tab; verify stop/download, sharing-ended recovery, storage warnings and 60-minute/500 MB limits. The automated browser test uses a fake camera stream; it does not validate the OS sharing picker.

## Advanced P2 backlog

These are not P0 release gates, but remain visible in the roadmap: localization, mesh/LED/10-bit output, native LTC/SMPTE, Ableton Link/failover, OBS/RTMP/Resi, physical/multichannel audio, third-party show formats, cloud revisions/conflict resolution and licensed adapters. Do not mark a feature supported without an implementation and, where applicable, vendor/format/credential approval.

3D LUTs, ordered effects and opt-in audio-reactive generated sources are implemented. Optional visual acceptance: import a known 3D `.cube` file on an image/video, compare a known pixel, verify CORS fallback and native file handling, and check reactive amplitude routing/reduced motion. The automated Chromium smoke uses a fake audio input and verifies nonzero amplitude; physical microphone and OS permissions remain separate.
