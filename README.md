# Overload

A workout, food and body weight tracker you install from the browser. Plain HTML, CSS and JavaScript, no build step needed.

## Put it online for free

A PWA needs an `https://` address, so opening `index.html` as a file will not install.

### GitHub Pages (no tools needed)

1. Sign in at github.com and create a new **public** repository, for example `overload`. Free accounts need a public repository for Pages. It holds the app's code, which includes the built-in workout plan, meals and daily targets. Anything you log stays on your phone.
2. Unzip this folder. In the repository choose **Add file > Upload files** and drag in everything *inside* the `overload` folder, so `index.html` sits at the top level. Commit.
3. Open **Settings > Pages**. Under "Build and deployment" choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. After a minute or two the app is at `https://YOUR-USERNAME.github.io/overload/`.

### Vercel

1. Install Node.js, open a terminal in this folder and run `npx vercel --prod`.
2. Sign in when asked and accept the defaults. It prints your address.

### Updating an app that is already online

Upload the new files over the old ones at the same address. Your logged data stays on the phone.

## Add it to your phone

**Install first, then start logging.** On iPhone the installed app keeps its data separately from Safari, so anything you log in Safari beforehand will not carry over (use Export and Import if it happens).

**iPhone:** open the address in Safari, tap **Share** (it may be behind the **...** button), choose **Add to Home Screen**, keep **Open as Web App** on if you see it, and tap **Add**.

**Android:** open the address in Chrome, tap the three-dot menu, then **Add to Home screen** or **Install app**.

Open it once while online. After that it works without a connection.

## Keep your data safe

Everything lives in this browser's `localStorage` on this phone. It survives closing the app and restarting the phone. It is lost if you delete the app, clear site data or change phones, so use **Settings > Export backup** now and then. Keep the same web address too: a new address starts empty.

## Good to know

- The rest timer keeps correct time if you switch apps, but phones pause web apps in the background, so the beep only plays while Overload is on screen. It asks the phone to keep the screen on during a rest.
- After you upload a change to the site, it shows up the second time you open the app.
- Pictures you add from the phone are shrunk to about 30 KB each. The browser allows roughly 5 MB in total.

- Calories are worked out from macros (protein and carbs x4, fat x9), the same as the macros sheet, unless you enter a label's calories for a food.
- The weekly check-in compares Monday-to-Sunday average weights: losing more than 0.5 kg a week, between 0.1 and 0.5, or flat.
- Changing meals inside the app is done on the phone. Editing `nutrition.js` only affects new installs.

## Files

| File | What it does |
| --- | --- |
| `index.html`, `app.js`, `styles.css` | The app |
| `exercises.js` | The 53 built-in exercises (names, tips, poses), your weekly plan and the set and rep targets |
| `nutrition.js` | The built-in meals, daily targets and veg days |
| `figure.js` | Draws the exercise illustrations |
| `manifest.json`, `sw.js`, `icons/` | Installing and offline use |
| `vendor/`, `fonts/` | Chart.js and Archivo, with their licences |
| `dev/` | Tailwind source. Only needed if you change CSS classes; the command is in `tailwind.config.js` |
