# Makam Tuner (web / phone version)

The same tuner as the Python app, running entirely in the browser: the phone's microphone,
pitch detection, perdes, çeşniler and solfège names all work on the device. No server and no Python.
Sound never leaves the phone.

It reads the same `makam_data.json` as the Python app, so you can copy that file over
whenever you change it.

## Put it on GitHub Pages

1. On github.com, create a new repository, e.g. `makam-tuner`. It must be **public** on a free
   GitHub plan, so Pages can serve it.
2. Unzip this archive. Use **Add file → Upload files** and drag in **the files inside the folder**,
   not the folder itself: `index.html`, `app.js`, `theory.js`, `pitch.js`, `makam_data.json`,
   `manifest.webmanifest`, `sw.js`, `.nojekyll` and the `icons` folder. Then commit.
   (`.nojekyll` is hidden on a Mac; in Finder press Cmd+Shift+. to see it. The app also works without it.)
3. Go to **Settings → Pages**, and under "Build and deployment" choose **Deploy from a branch**,
   branch **main**, folder **/ (root)**, then **Save**.
4. After a minute or two the page is live at `https://<your-user-name>.github.io/makam-tuner/`.

## Use it on Android

1. Open that address in **Chrome** and tap **🎤 Başlat**. Allow the microphone when asked.
2. To make it an app: Chrome menu **⋮ → Add to Home screen** (or **Install app**). It then opens
   full-screen from its own icon, and works offline after the first visit.
3. The **⚙** button opens the settings: ahenk, diapason, makam, çeşni, tolerance, threshold,
   hold time and language. Your choices are remembered on the phone. **Varsayılanlara dön / Reset to defaults**
   goes back to the `"defaults"` in `makam_data.json`.
4. The screen stays on while the tuner is running.

**Mikrofonsuz demo** (or the address with `?demo` at the end) plays a test tone so you can try the
display without the microphone.

It also works in Safari on iPhone and in any desktop browser.

## Changing the data

Edit `makam_data.json` on GitHub (pencil icon) or upload a new copy. The format is the same as
in the Python app; see its README. Phones pick up the new file the next time the app is opened
with an internet connection.

Settings you chose on the phone take priority over `"defaults"`. Use **Reset to defaults** after
changing the defaults. A perde, makam or çeşni that no longer exists in the new data is simply
skipped.

If the file has a mistake (e.g. a misspelled perde name), the start screen shows the error message.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout and styles |
| `app.js` | Microphone, settings, display (dial, names, solfège symbols) |
| `theory.js` | Ahenk, perde düzeni, makam, çeşni and koma calculations (port of `theory.py`) |
| `pitch.js` | Pitch detection, YIN (port of `pitch.py`) |
| `makam_data.json` | Your perdes, makams, çeşniler and defaults |
| `manifest.webmanifest`, `sw.js`, `icons/` | "Add to Home screen" and offline support |

The JavaScript gives the same results as the Python app. It was checked on 51,200 readings across all
ahenks, makams and çeşniler of your data, with no differences.

The microphone only works over https (GitHub Pages provides it) or on `localhost`. Opening
`index.html` directly from your disk will not work. To try it on the laptop, run
`python3 -m http.server` in this folder and open `http://localhost:8000`.
