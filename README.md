# CollegeERP

CollegeERP is a React application with Vercel serverless API routes and TiDB Cloud (MySQL-compatible) storage.

## Database setup

For a new database, run [`database/schema.sql`](./database/schema.sql). It creates the platform, tenant, role/page, course/student, and timetable tables and seeds the requested module/page catalog. The initial setup screen creates the first **Superadmin**; there is no hard-coded Superadmin login.

If you already installed the earlier CollegeERP schema, back up your database, run [`database/upgrade-existing.sql`](./database/upgrade-existing.sql) once, then run `database/schema.sql` to seed the new catalog and Superadmin page access.

Configure these environment variables in Vercel:

- `DB_HOST`, `DB_PORT` (usually `4000`), `DB_USER`, `DB_PASSWORD`, `DB_NAME`
- `DB_SSL=true`
- `SESSION_SECRET`: a private random value of at least 32 characters

Import the repository into Vercel and deploy. Vercel builds the React client and serves API requests through the shared `api/index.js` serverless function; redeploy after pulling updates so Vercel packages the function entry point. For local development, copy `.env.example` to `.env.local`, configure TiDB, then run `npx vercel dev`. `npm run dev` starts only the Vite client.

## Platform setup

Superadmin navigation contains only **Organization**, **College**, and **Modules**. Organizations choose their available application modules. Colleges select a subset, receive an `Administration` role with access to the selected modules and System Settings pages, and receive a username in the form `admin.<code>`.

The initial college password is `admin@123`; it is bcrypt-hashed and the account is required to change it before using the application. Treat the displayed initial credential as sensitive and share it only with that college's administrator. Organization and college logos are validated PNG, JPEG, or WebP images (up to 2 MB) and stored in TiDB.

Organization and college lists support name search and 25-record pagination. The sidebar is collapsed by default and can be expanded from the top bar.

## College pages

The requested college modules/pages are seeded in `modules` and `pages` and are available for assignment through role permissions. The timetable pages are implemented: period timings, timetable entry, class timetable matrix, staff timetable matrix, and personal staff/student timetable pages. A student's personal timetable uses the student's email, class, and section to find the profile; staff timetable matches the teacher name to the signed-in user's name. Link those records in Student/Staff account setup for personal views to resolve.

Other requested menu entries are available as role-assignable placeholder pages for later workflow implementation.

## Access and storage

Navigation is assembled from `roles_pages` and college module assignments; protected API routes check the same page permissions and scope college data by the signed-in user's college. Passwords are stored as bcrypt hashes and sessions use signed HTTP-only cookies. No database credentials are committed to the application.
