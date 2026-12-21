# RideEase – Campus Ride Share

RideEase is a campus ride-share mini project. Phase 2 adds email-delivered temporary credentials, forced first-login password changes, student profile editing, and private gender connection preferences.

## Run locally

1. In a terminal, start the backend:

   ```powershell
   cd Backend
   npm install
   npm run dev
   ```

   The backend reads `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `COLLEGE_EMAIL_DOMAIN`, and `SMTP_*` settings from `Backend/.env`. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true` or `false`), `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` with your provider's values before registering; blank SMTP settings intentionally make credential delivery fail safely.

2. In a second terminal, start the frontend:

   ```powershell
   cd Frontend
   npm install
   npm run dev
   ```

   Vite forwards `/api` requests to the backend on port 8000.

The registration domain is configured by `COLLEGE_EMAIL_DOMAIN`. Domain matching is only an academic-prototype restriction; it does not verify that a person currently attends the college. Temporary passwords are sent only by email, expire after 24 hours, and must be changed after first sign-in. Profile gender and connection preference are visible only through the authenticated student's profile API.

The authenticated profile endpoints are `GET/PATCH /api/profile` and `PATCH /api/profile/preferences`. Registration and credential resend are rate-limited. If SMTP delivery fails, the account remains pending and can be retried using the same USN/email or the resend form on the registration page.

Authenticated ride endpoints include `POST/GET /api/rides`, `GET /api/rides/mine`, `GET/PATCH /api/rides/:id`, and `PATCH /api/rides/:id/cancel`. `GET /api/locations/search?query=...` provides explicit place search for the map picker. `POST /api/rides/:id/route`, `GET /api/rides/:id/matches`, and `GET /api/rides/matches/mine` support route refresh and matching. New rides store the pickup and destination coordinates explicitly confirmed on the map in the existing `[longitude, latitude]` fields, alongside their readable names and any calculated GeoJSON route. Matching uses sampled road geometry, route direction, same travel date, a 60-minute departure window, open status, capacity and mutual gender-preference compatibility. Potential matches are not confirmed shared rides.

## Phase 4 geospatial configuration

During ride creation, choose pickup and destination separately on the Leaflet/OpenStreetMap map. Click or drag each marker, or use the browser's current-location feature after explicitly clicking its button, then confirm the point. Search is submitted only when the student presses **Search map**; it moves the marker to the Nominatim match for `place or landmark, area, city`, which the student can inspect, adjust and confirm. The readable name is editable independently of the selected coordinates. The map starts around Bengaluru but allows selection anywhere.

The backend defaults to `GEOSPATIAL_MODE=mock`; this mode makes no external geocoding or routing requests and supports these sample place names: `Global Academy of Technology`, `Nagarbhavi`, `Majestic Bus Station`, `Basavanagudi`, and `Jayanagar`. Search in mock mode is limited to those fixtures, but map clicking and coordinate selection work anywhere without Nominatim. Mock routing uses synthetic straight-line routes for development only. In `live` mode, explicit map searches use the existing queued and cached Nominatim service; map-selected coordinates are never replaced with geocoded coordinates. Existing rides without coordinates retain the legacy name-geocoding fallback if their route is explicitly calculated.

To explicitly use live public services, set these values in `Backend/.env`:

```env
GEOSPATIAL_MODE=live
GEOCODING_PROVIDER=nominatim
NOMINATIM_BASE_URL=https://nominatim.openstreetmap.org
NOMINATIM_USER_AGENT=RideEase/1.0
NOMINATIM_CONTACT=
OSRM_BASE_URL=https://router.project-osrm.org
```

Nominatim and the OSRM demo are public shared services: they require no account, API key, payment method or subscription, but are policy-limited and not guaranteed. Nominatim requests are made only after an explicit map search or when a legacy ride without coordinates needs routing. Successful lookups and routes are cached in MongoDB. Separate backend queues serialize geocoding and routing with at least one second between requests, deduplicate identical pending requests and reject excess queued work. Do not run multiple backend instances for this prototype: the queues are process-local. OpenStreetMap standard tiles display visible attribution and remain subject to the tile usage policy; tile availability is not guaranteed. There is no automatic paid-provider fallback.

Thresholds can be adjusted in `Backend/.env`: `RIDE_MATCH_OVERLAP_THRESHOLD` (default `60`), `RIDE_MATCH_TIME_WINDOW_MINUTES` (default `60`), `RIDE_MATCH_SAMPLE_INTERVAL_METERS` (default `250`), `RIDE_MATCH_MAX_DISTANCE_METERS` (default `500`), and `RIDE_MATCH_TIMEZONE` (default `Asia/Kolkata`).

DBSCAN suggestions are evaluated when a student loads or refreshes **Smart Ride Suggestions**. At least two distinct creators must have similar, upcoming open rides that have each been waiting for `RIDE_DEMAND_WAIT_MINUTES` (default `15`; the example sets `1`). The suggestion is shown to participants in that group only when everyone can fit into one of those rides and the participants' gender preferences are compatible. Similarity uses saved coordinates where available, or the exact normalized location-name fallback for legacy rides; with the example settings, coordinate locations are within `5 km` and departures within `1 minute`. `RIDE_DEMAND_FULL_WAIT_MINUTES` is still accepted as a legacy alias.

Run the backend tests with `cd Backend; npm test`. They use synthetic route geometries and mocked provider responses, and do not contact external services. They cover identical, partial, unrelated and reverse-direction routes, time/date, status, capacity and mutual-gender filters, contextual location selection, unresolved ambiguity, and OSRM failure/no-route responses. For manual API checks, start MongoDB and the backend in mock mode, create future rides using the sample place names with area and city, and open the ride details. Mock routes are straight lines, so road-overlap outcomes should be tested with the synthetic geometry tests; live OSRM geometry is not guaranteed to produce a particular match.

## Manual checks

1. Configure valid SMTP values in `Backend/.env`, then register a new student using an unused USN and a `COLLEGE_EMAIL_DOMAIN` address. The browser should show only a sent-email message; the temporary password should arrive in that mailbox.
2. Try registering the same student again and confirm the duplicate is rejected. To exercise a delivery failure, use invalid SMTP settings and confirm registration remains pending; restore SMTP and retry with the same USN/email or use the resend form.
3. Sign in with the emailed temporary password. Confirm the app requires a new password before showing the dashboard, then sign in again using the new password.
4. Open **Profile**. Confirm values are read-only initially; use **Edit profile**, change the name or preferences, then **Cancel** to verify values revert. Repeat and save; refresh to verify the changes persisted.
5. Create a ride by selecting and confirming separate pickup and destination points. Verify each coordinate pair is saved, the preview shows both markers, and the ride appears in **My rides** and **Available rides**. Searching requires an explicit submit; clicking or dragging the marker does not trigger geocoding or route requests.
6. In **Available rides**, verify the creator sees **Your created ride** instead of **Request to Join**; another eligible student should still be able to request to join.
7. Edit an open ride and verify the saved coordinates load into the picker; changing only a readable name does not change its coordinates. Then cancel it and verify the cancelled ride has no edit/cancel controls and invalid/past departure times and non-creator modifications are rejected.
8. Sign out and confirm `/dashboard`, `/profile`, and ride pages redirect to sign-in. Confirm unauthenticated requests to `/api/profile`, `/api/rides`, and `/api/locations/search` return `401`.
