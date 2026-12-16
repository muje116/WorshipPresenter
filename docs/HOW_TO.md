# WorshipPresenter How To

## Projectors and External Displays

1. Connect the projector, TV, monitor, or other display to the computer.
2. Open WorshipPresenter and go to Settings.
3. Under **Settings → Displays**, check **Detected Displays** and select an output card. The card’s **Display** dropdown assigns that output to a connected physical display; **Routing enabled** controls whether it is included when no output windows are open.
4. Choose **Go Live Here** to open or reuse a fullscreen output on a selected display, or **Window Here** for a windowed preview.
5. Choose **Go Live on All Secondary** to open fullscreen outputs on every non-primary display.
6. Use **Show** to bring a hidden output window back, **Fullscreen** to toggle presentation mode, and **Resize** for a windowed preview.
7. Select an output, open **Canvas & Geometry**, set resolution, aspect ratio and overscan, then choose **Apply Changes**. Assignments and geometry are saved locally; a configured output is reopened on its assigned display when available. **Routing & Windows** groups output windows and Looks; use **Appearance & Looks → Scene** to return an output to its scene background after a color override. **Stage Display** contains the stage layout and chord guidance.

When an external display is detected while the app is running, WorshipPresenter automatically creates or restores a fullscreen output on that display. Browser preview opens output tabs, not physical monitors; use the desktop app for native monitor assignment and fullscreen.

## Searching and Presenting Scripture and Songs

- In **Scripture**, type a reference (`John 3:16`, `Jn 3:16-18`, `Psalm 23:1`) or verse words. Results update as you type; only matching verses remain in the list. Press Enter to select an exact reference without sending it live.
- Clicking a verse sends it live immediately unless **Send live on click** is unchecked or presentation is paused. The inspector and preview show the same selection.
- Select multiple verses with checkboxes, Ctrl/⌘-click, or Shift-click for a range. The selected verses are shown together as a passage; **Send selected** sends them explicitly and **Select all visible** selects the current results.
- In **Library**, search matches song titles, artists, and lyrics/section text instantly. Clear the search to restore the full list.

## Bible Downloads and Imports

WorshipPresenter can directly download public-domain or public-use Bible JSON sources that permit redistribution. Current direct-download sources include:

- KJV: King James Version
- WEB: World English Bible
- ASV: American Standard Version
- BBE: Bible in Basic English

Some popular translations are copyrighted and require a publisher license, API key, or authorized OSIS file. The app lists them as sources, but does not download their full text directly:

- NLT: Tyndale NLT API
- NIV: Biblica/Zondervan permissions
- NKJV: HarperCollins permissions
- The Passion Translation: publisher permission
- The Message: NavPress permission
- ESV: Crossway ESV API
- Good News Translation: API.Bible / Digital Bible Library licensing

To use a licensed Bible in WorshipPresenter, get permission from the publisher or provider, then import an authorized OSIS XML file from Scripture > Import OSIS Bible.

WorshipPresenter can also try to import readable EasyWorship `.ewb` Bible files from Scripture > Import EasyWorship EWB. The importer supports the documented old EasyWorship binary Bible format and simple readable SQLite verse tables. Some purchased EasyWorship Bible plugins are protected or stored in a compressed proprietary SQLite schema; those may require an OSIS export or a licensed API instead.

## Live Scripture

1. Open **Live Scripture** in the sidebar. Choose **Local Whisper** for private/offline transcription after initial setup, or **Browser speech** for an online fallback.
2. In local mode, select the connected microphone and choose **Start listening**. Browser speech uses the system default microphone; the browser may send audio to its speech provider.
3. Watch the activity meter and transcript. Explicit English references such as `John 3:16` and `first Corinthians chapter thirteen verses four to five` can display automatically. Distinctive quotations require repeated observations; ambiguous matches require operator approval.
4. Use **Preview**, **Send live**, or **Queue** for detected verses. Automatic notes and operator notes are saved locally; use **Session history** to reopen them and **Export Markdown/Text/JSON** to save a copy.
5. If the local engine is unavailable, choose **Install local engine**. It requires Python 3.10+ and internet for the first model/dependency download. From a development checkout, `npm run speech:setup` performs the same setup. The microphone is not accessed until you start listening.

## Positioning and Resizing Words

1. Open **Song Editor** and select **Text & Position** in the inspector.
2. Set **Vertical Position** to Top Half, Center, or Bottom Half; adjust **Content Width** and **Content Height** to resize the lyric/scripture area.
3. Set **Text Alignment**, font and color. Use **Horizontal offset** and **Vertical offset** for precise positioning, or **Reset offsets** to return to automatic alignment.
4. Open **Background & Style** to choose an image/video, gradient or color. The editor preview and live output share the same geometry; send live to apply it.
5. Select **Save as Template** to save the complete style. Reopen **Settings → Canvas & Geometry → Theme Presets** to apply it, including after an app/browser reload. Re-saving the same name updates that template.

Words can be shown over still images and videos. The output renderer keeps media full-screen and overlays the text area using the chosen position, width, height, font, and color. In **Scripture**, the same positioning controls are available in the **Presentation** panel.

## Media and Slide Designer

- In **Media**, select **Import Media** to add images or videos. The browser preview accepts files up to 25 MB each and stores them in the current browser; use Electron for larger media. Browser preview is not a substitute for native codec testing.
- Select an asset to inspect its file, preview it, or send it to preview/live. When a file is marked missing, **Relink File** updates the same asset without creating a duplicate or discarding its name, folder or tags.
- In **Slide Designer**, choose **New Slide**, add text, scripture, images, video, shapes, overlays or other layers, then use **Preview** or **Send Live**. Use **Save** to retain a slide. Without an open desktop project, browser drafts are saved in the current browser; reusable scene templates require a desktop project. The canvas composites all visible layers; hidden layers do not appear in the preview or output.
- A browser output is a separate tab, not a physical monitor; use Electron to assign native displays and fullscreen outputs.

## Building an Installer

1. Update `version` in `package.json` before each release.
2. Run `npm run build`.
3. Run `npm run dist:win` to create a Windows NSIS installer in `release`.

The About section reads the application version from Electron, which comes from `package.json`.
