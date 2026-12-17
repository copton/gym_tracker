# gym_tracker

A small phone web app for tracking gym workouts. Currently a "hello world" skeleton.

- Data is stored **only on the device**. Nothing is sent to a server.
- Same architecture as [pdtr](https://github.com/copton/pdtr): Svelte 5 + TypeScript + Vite, installable PWA, deployed to GitHub Pages.

## Develop

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # type check
npm test         # unit tests
npm run build    # production build in dist/
```

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`: type check, tests, build, then deploy to GitHub Pages.
Pull requests run the same checks without deploying.

One-time setup: in the GitHub repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
The app will then be at `https://<user>.github.io/<repo>/`.

The **About** tab shows the build time, so you can check that the phone has picked up the latest deploy.

## Install on the phone

Open the URL, then use **Share → Add to Home Screen** (iOS Safari) or **⋮ → Add to Home screen / Install app** (Android Chrome).
Always open the app from the home-screen icon: on iOS the installed app keeps its own storage, separate from the
browser tab, and is not subject to Safari's 7-day clearing of website data.
