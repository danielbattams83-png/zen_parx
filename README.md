# Stillspace

A responsive 3D Zen garden built with Vite, React, Tailwind CSS, React Three Fiber, and Drei. Choose **Rake** to draw fine, classic, or wide multi-tine grooves in the sand, or **Move stones** to select, drag, and rotate a stone. **Smooth sand** clears the rake marks.

**Freeze** saves the sand texture and stone arrangement to Local Storage, hides the editing controls, and enables gentle ambient motion. The frozen garden is restored on the next visit; tap the unlock icon to edit again. The production PWA includes an installable web manifest and an offline service worker.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`. The production build includes the PWA manifest and service worker for offline use.
