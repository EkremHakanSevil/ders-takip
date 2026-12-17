# Ders Takip

[Türkçe](README.md)

A class schedule and attendance tracker that helps students avoid failing a course through absences, built as a web app for the iPhone home screen. The interface is in Turkish; the name means "class tracker". It sends an "attended?" notification when a class ends, calculates how many remaining classes you need to attend based on the attendance requirement, and warns you of failure risk in advance.

Creating an account on the live version (https://ders-takip.ders-takip.workers.dev) requires an invite code. Visitors can check the screenshots below to see how the app works.

## Screenshots

The courses and records shown are sample data.

<p>
<img src="docs/ekran/bugun.png" width="200" alt="Today screen">
<img src="docs/ekran/program.png" width="200" alt="Weekly schedule screen">
<img src="docs/ekran/dersler.png" width="200" alt="Courses screen">
<img src="docs/ekran/ders.png" width="200" alt="Course detail and attendance history screen">
</p>

## Features

- Sends an "attended?" notification at class end time in the phone's local time zone, and sends a warning 1 hour before class when the status is "Last chance" or "No skips left".
- Calculates the current attendance percentage, minimum remaining classes to attend, remaining skips, and pace warnings for each course.
- Marks a week as "no class" (holidays, midterms) with a single tap on the weekly schedule; recorded answers can be changed later.
- Opens and accepts attendance answers offline, then syncs records and the notification schedule when an internet connection returns.
- Accounts use a username and password, with no email address. A recovery code, shown once at signup, restores access if the password is forgotten. Records sync across devices.
- Runs as a home-screen web app with no App Store distribution or weekly re-signing required.

## Attendance calculation

For each course, the calculation uses these values (classes marked "not held" are excluded):

- `N`: total classes in the term
- `p`: required attendance percentage
- `R`: `ceil(N x p / 100)` (total classes required to attend)
- `A`: attended classes
- `M`: missed classes
- `K`: remaining classes (upcoming classes plus pending answers)
- Required to attend = `R - A`, with a minimum of 0
- Remaining skips = `(N - R) - M`
- Current attendance = `A / (A + M)` (hidden when there are no answers yet)

Example: With 14 weeks, 1 class per week, and a 60% requirement, `R = 9`. At the end of week 8 with `A = 5` and `M = 3`, attendance is 63%, the user must attend at least 4 of the remaining 6 classes, and 2 skips remain.

## Technical decisions

- **Cloudflare Worker + D1:** Chosen to serve app files, the API, the per-minute notification cron, and the database from a single free-tier deployment.
- **No runtime external packages:** `package.json` only lists `devDependencies`; both the Worker and the browser code run without external runtime dependencies.
- **Web Push encryption with WebCrypto:** Encryption and VAPID signing are written on the built-in `crypto.subtle` API to avoid a dependency; the output is tested byte for byte against the RFC 8291 example.
- **Client-side PBKDF2:** Password derivation (PBKDF2-SHA-256, 600,000 iterations) runs on the device to stay within the free Worker plan's 10 ms CPU limit.
- **Offline support and last-write-wins sync:** Record-level syncing allows the app to open and record answers offline while resolving conflicting edits across devices with the latest change.

## Folder structure

- `public/core/`: calendar, attendance calculation, and notification list (pure logic)
- `public/`: app screens, local device copy (`store.js`), offline shell and push handler (`sw.js`)
- `src/`: Cloudflare Worker (accounts, sync, and per-minute notification delivery)
- `migrations/`: D1 database tables
- `scripts/`: `make-keys.mjs` (VAPID key generation) and `stamp.mjs` (list and version of files cached for offline use)
- `docs/`: design and decisions (in Turkish)

## Setting up your own copy

You need Node.js and a free Cloudflare account.

1. Install dependencies:

```sh
npm install
```

2. Generate the VAPID key pair (creates `.dev.vars`):

```sh
npm run keys
```

3. Add your invite code to `.dev.vars`. Write it in uppercase and make it hard to guess; the app uppercases whatever is typed before comparing:

```env
INVITE_CODE=YOUR-INVITE-CODE
```

4. Sign in to Cloudflare and create your own D1 database. Then, in `wrangler.jsonc`, set `database_id` to the ID the command prints and `VAPID_SUBJECT` to your own app's https address:

```sh
npx wrangler login
npx wrangler d1 create ders-takip
```

5. Apply local and remote database migrations:

```sh
npx wrangler d1 migrations apply ders-takip --local
npx wrangler d1 migrations apply ders-takip --remote
```

6. Run locally:

```sh
npm run dev
```

7. Upload secrets to Cloudflare and deploy:

```sh
npx wrangler secret bulk .dev.vars
npm run deploy
```

Do not share `.dev.vars`. If you change the `VAPID_*` keys later, registered phones stop receiving notifications.

## Tests

To run tests and type checking:

```sh
npm test
npm run check
```

`npm test` runs unit tests with Vitest (covering attendance calculation, calendar logic, and account data isolation), and `npm run check` runs TypeScript type checking. `npm run deploy` runs both checks automatically before deploying.

## License

[MIT](LICENSE)
