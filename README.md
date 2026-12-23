# OIM3D

Guided car photos, 360 spins and studio backgrounds for dealerships, by Ocean In Motion.

Runs in Safari and Chrome on a phone. No build step: the files here are the app.

## What works
- Add a car, with VIN lookup (NHTSA's free service)
- Exterior 360: 16 angles, with roof and tire lines, a center mark, a walk-around ring, a level and plain directions
- Close-ups with a level, a blur check on the full photo, and retakes
- Interior 360: add a photo from any 360 camera, look around, set the opening view
- Studio backgrounds made on the phone, with the original kept
- Photoroom cutouts through a private Supabase function (`supabase/functions/cutout`), run only when asked
- Every photo saved on the phone first, then shared or saved as one zip

## Not built yet
- Dealer website connection, logins, cloud backup, direct 360 camera control, store apps

## Files
- `js/geometry.js` guide math (test: `node tests/geometry.test.mjs`)
- `js/camera.js` guided camera; `js/vision.js`, `js/vision-worker.js` car finder and cutout; `js/pano.js` interior viewer
- `js/db.js` on-phone storage; `js/main.js` screens; `sw.js` offline copy

Never put an API key in this repo. It is public.

## Third-party
YOLOX nano (Apache 2.0), U2-Net small (Apache 2.0), ONNX Runtime Web (MIT).
