# Throttle

Tracks fuel fill-ups for one or more vehicles (it started with the Royal Enfield) and works
out mileage, ₹/L, ₹/km, km/day and range from them, per vehicle. It replaces the fuel
spreadsheet.

Throttle is a standalone app with its own PostgreSQL database. It shares no data, files or
database with Fintra, Nivesh or the hub.

Stack: Next.js 16 + shadcn/ui + Recharts (same as Fintra), PostgreSQL via `pg`.

## Setup (first time)

1. **Node 22 or newer.**
2. **PostgreSQL 15 or newer, running locally.** For example:
   `winget install --id PostgreSQL.PostgreSQL.17 --exact`, which installs a Windows service.
   Then create a login and a database just for Throttle (in `psql` as `postgres`):

   ```sql
   create role throttle login password 'pick-a-password';
   create database throttle owner throttle;
   ```

3. **Config.** Copy `.env.example` to `.env` and set `DATABASE_URL` to match:

   ```powershell
   Copy-Item .env.example .env
   ```

4. **Install, migrate, import the spreadsheet rows:**

   ```powershell
   npm install
   npm run migrate
   npm run seed
   ```

## Run

```powershell
npm start
```

Then open http://localhost:8600 (or `http://localhost:8600<BASE_PATH>` if `BASE_PATH` is set).

`npm start` applies any pending migrations, builds the app if this is the first start or the
code or `BASE_PATH` changed, then serves it. The first start takes about half a minute for
the build; later starts take a second or two. Ctrl+C stops it.

For development with hot reload: `npm run dev` (same port).

Health check: `GET /health` (under `BASE_PATH` if set) returns `200 {"status":"ok"}`, or
`503` when the database can't be reached.

## Test

```powershell
npm test
```

The tests start their own throwaway PostgreSQL 17 (the `embedded-postgres` dev package
downloads it on `npm install`), so they never touch your real database. To test against a
server you run instead, set `TEST_DATABASE_URL` to a **disposable** database; the tests wipe it.

- `tests/calc.test.js`: every derived value and summary metric, checked against the
  spreadsheet figures.
- `tests/validation.test.js`: every validation rule.
- `tests/database.test.js`: migrations (including upgrading a single-vehicle database), the
  10-row seed import and its derived values, the same rules enforced through the database
  layer, vehicles (add, unique names, per-vehicle figures, delete rules), owner isolation.

## Environment variables

All in `.env` (git-ignored). `.env.example` documents each one.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | (required) | PostgreSQL connection string |
| `HOST` | `127.0.0.1` | Listen address. The default keeps it off your network |
| `PORT` | `8600` | Listen port |
| `BASE_PATH` | empty | Serve under a sub-path, e.g. `/throttle`, for the hub |
| `OWNER_ID` | `00000000-0000-0000-0000-000000000001` | Owner of every row until there's login |
| `VEHICLE_NAME` | `Royal Enfield` | Name of the vehicle created on first run (when there are none) |
| `APP_TIMEZONE` | `Asia/Kolkata` | Decides "today" for the date default and the no-future-dates rule |
| `DEFAULT_TANK_CAPACITY_LITRES` | `13` | Pre-filled tank size for a new vehicle |
| `DEFAULT_USABLE_LITRES_FOR_RANGE` | `13` | Pre-filled usable litres for a new vehicle |
| `TEST_DATABASE_URL` | unset | Optional disposable database for `npm test` |

## Vehicles

Every fill-up belongs to one vehicle, and every figure (mileage, ₹/km, totals, range, the
fuel breakdown, the CSV export) comes from the selected vehicle's fill-ups only. Tank
capacity and usable litres are per vehicle too; **Settings** edits the selected one.

- Pick a vehicle from the menu next to the Throttle name. The **Vehicles** tab lists them
  all with their fill-up counts. Both offer **Add vehicle** and delete.
- Names are unique, ignoring case and repeated spaces. Make/model and registration are optional.
- Deleting a vehicle deletes its fill-ups too. The dialog fetches a fresh count, says how
  many fill-ups will go, offers that vehicle's CSV first, and asks you to type the name.
  The count is sent with the delete, and the server refuses if it has changed since.
- Your only vehicle can't be deleted; add another first.
- The UI remembers the last vehicle in `localStorage` (`throttle.activeVehicleId`).

API (same shape as Nivesh's profiles): `GET /api/vehicles` (with `fill_up_count`),
`POST /api/vehicles`, `DELETE /api/vehicles/{id}?expected_fill_ups=N` (409 when it's the
last vehicle or the count doesn't match). Per-vehicle routes (`/api/fill-ups`,
`/api/settings`) read the vehicle from the `X-Vehicle-Id` header, and `/api/export` from
`?vehicle_id=`. With neither, they use the oldest vehicle. An unknown id is a 404, never a
silent fallback.

## Migrations

Schema changes are plain SQL files in `migrations/`, named `YYYYMMDDHHMMSS_description.sql`
(the same naming the Supabase CLI uses). `npm run migrate` applies the ones not yet recorded
in the `schema_migrations` table, in name order, each in its own transaction. `npm start`
runs it too.

To change the schema, add a new file with a later timestamp. Never edit one that has
already run.

## Seed data

`npm run seed` imports the 10 fill-ups from the spreadsheet (`lib/seed.js`), with fuel type
unset. It only imports when the vehicle has no fill-ups yet, so running it again does
nothing. Set each fuel type from **History**: unset rows show an amber **Set fuel** button.

## How the numbers work

Each fill-up is compared with the one before it by date. The first fill-up is the starting
point: it has no distance, and its litres and spend are left out of the totals.

- distance = odometer − previous odometer
- km/L = distance ÷ this fill-up's litres
- ₹/L = amount ÷ litres
- days = calendar days since the previous fill-up; km/day = distance ÷ days
- ₹/km (per row) = this fill-up's amount ÷ distance
- range = odometer + km/L × usable litres (from Settings)
- Overall km/L = total distance ÷ total litres; ₹/km = total spend ÷ total distance;
  km/day = total distance ÷ days from the first to the latest fill-up

**Fuel breakdown.** ₹/L is per fuel bought. Mileage and ₹/km are credited to the fuel that
was *burned*: the riding between fill-up N-1 and N used the fuel bought at N-1, so it counts
toward N-1's fuel type. A fuel you've just switched to shows mileage only after the next
fill-up.

## Hosting on Supabase later

- The migrations are plain PostgreSQL. Run `npm run migrate` with `DATABASE_URL` set to the
  Supabase connection string, or copy the files into `supabase/migrations/`.
- Every table has `owner_id`. Row level security is already enabled, with no policies, so
  Supabase's public API can't read the tables. Login means adding policies that compare
  `owner_id` with `auth.uid()` and taking the owner from the session instead of `OWNER_ID`.

## Adding it to the hub

The hub isn't changed yet. When you add it, Throttle runs on port 8600, starts with
`npm start` in this folder, and answers `/health`. Use `localhost` in the hub's `url`.
