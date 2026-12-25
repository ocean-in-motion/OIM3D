# OIM3D

Guided car photos, 360 spins and studio backgrounds for dealerships, by Ocean In Motion.

Runs in Safari and Chrome on a phone. No build step: the files here are the app.

## What works
- Exterior 360: roof and tire lines, a full-height center line, a level, an example picture for each angle. Walk either way; the ring picks the nearest spot not taken yet
- Exterior and interior close-ups, a blur check, retakes, interior 360 with a chosen opening view
- Four batches (exterior 360, exterior close-ups, interior close-ups, interior 360), each with its own Start over
- An example picture in the corner for every photo, close-ups included
- After the first photo the guide locks on: brackets follow the car, an arrow slides to the next angle, and a line rises or drops if the phone does
- Showroom backgrounds (dark, bright or skyline) on a turntable that turns with the car, with each dealer's logo on the wall. The shadow and reflection follow the camera angle
- Cutouts on the phone, or by Photoroom through a private Supabase function (`supabase/functions/cutout`)
- Dealer sites: pulls the cars from WordPress/WooCommerce, sends photos to a listed car, or adds a new car as a draft
- Every photo is saved on the phone first, then sent, shared or zipped

## Dealer sites
Install `wordpress/oim3d-connect.zip` on the site (Plugins, Add New, Upload). Open OIM3D in the dashboard, make a connection, and scan the code with the phone. The 360 appears on each car's page; `[oim3d_spin]` places it by hand.

## Not built yet
- Sites that aren't on WordPress, staff logins, cloud backup, direct 360 camera control, store apps

## Files
- `js/geometry.js` guide math (test: `node tests/geometry.test.mjs`)
- `js/camera.js` guided camera; `js/vision.js`, `js/vision-worker.js` car finder and cutout; `js/pano.js` interior viewer
- `js/room.js` showroom and logo; `js/spin.js` 360 viewer; `js/sites.js` dealer sites; `wordpress/oim3d-connect` the plugin
- `js/db.js` on-phone storage; `js/main.js` screens; `sw.js` offline copy

Never put an API key in this repo. It is public.

## Third-party
YOLOX nano (Apache 2.0), U2-Net small (Apache 2.0), ONNX Runtime Web (MIT), QR Code Generator by Kazuhiko Arase (MIT). The showrooms and example cars are original renders.
