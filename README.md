# CollegeERP

CollegeERP is a React application with Vercel serverless API routes and TiDB Cloud (MySQL-compatible) storage.

## Database setup

For a brand-new database, run the root [`db.sql`](./db.sql) once. It is a standalone complete fresh-install schema containing all current tables, indexes, seed modules/pages, and features; it is kept synchronized with [`database/schema.sql`](./database/schema.sql). It creates/selects the `collegeerp` database, so configure Vercel's `DB_NAME=collegeerp` or change the `CREATE DATABASE` and `USE` statements before importing. Do not run upgrade scripts after `db.sql`; their changes are already included. The initial setup screen creates the first **Superadmin**; there is no hard-coded Superadmin login.

For an existing/original installation, do not import `db.sql` as an upgrade. Back up the database and use the applicable one-time migrations: original schema → [`database/upgrade-existing.sql`](./database/upgrade-existing.sql), [`database/schema.sql`](./database/schema.sql), [`database/upgrade-academic-management.sql`](./database/upgrade-academic-management.sql), then [`database/upgrade-attendance-exams.sql`](./database/upgrade-attendance-exams.sql); if academic management is already installed, run `schema.sql` followed by `upgrade-attendance-exams.sql`. The migrations extend existing student/course records, add role landing-page support, and grant workflow pages to each college's `Administration` role while preserving custom role permissions. Do not run one-time migrations more than once.

After the applicable migrations above, run [`database/upgrade-semester-assignments.sql`](./database/upgrade-semester-assignments.sql) once to enable semester subject mapping, staff subject assignments, and semester staff roles. Run [`database/upgrade-attendance-notifications.sql`](./database/upgrade-attendance-notifications.sql) once to add the current academic year, move semester subject allocation into App Settings, and enable attendance notifications. Then run [`database/upgrade-classroom-work.sql`](./database/upgrade-classroom-work.sql) once to add staff assignments, activities, notes, student submissions, and their portal pages.

Run [`database/upgrade-exam-workflow.sql`](./database/upgrade-exam-workflow.sql) once on existing installations to add exam dates/types, grade points/descriptions, and separate mark-submission status. If Staff Portal → My Exam displays the schema-missing error, back up the database and verify the applicable existing-install migration sequence above has completed, including this script. Fresh installations using `db.sql` already include these fields.

Run [`database/upgrade-timetable-workflow.sql`](./database/upgrade-timetable-workflow.sql) once on existing installations after the academic management and semester-assignment migrations. It adds session-aware period timings and the draft/published timetable model while retaining legacy timetable rows. Fresh installations using `db.sql` already include these fields and tables.

Run [`database/upgrade-club-management.sql`](./database/upgrade-club-management.sql) once on existing installations to add clubs, coordinator assignments, memberships, activities and registrations, meeting attendance, achievements, supporting files, and their portal pages. Fresh installations using `db.sql` already include the club tables and pages.

Run [`database/upgrade-portal-messages.sql`](./database/upgrade-portal-messages.sql) once on existing installations after the attendance, classroom, exam, and club upgrades. It enables student/staff messaging and notification event de-duplication. Fresh installations using `db.sql` already include these tables and columns.

Run [`database/upgrade-certificate-pages.sql`](./database/upgrade-certificate-pages.sql) once on existing installations to add the Certificate module and its five navigation pages. Enable the module for the organization and college, then grant page access to the appropriate roles. These pages currently use the standard unconfigured-page view.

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

The requested college modules/pages are seeded in `modules` and `pages` and are available for assignment through role permissions. Roles can select a landing page from their allowed pages. Parent accounts can switch between linked students; the selected student context is validated on student-portal requests and is held in the current app session. Timetable management supports global or academic-session period sets, non-overlapping class/break timings, class/section drafts, Monday–Saturday subject/staff/room assignments, conflict checks, copying, and publishing. Only published schedules appear in student and staff portals; student schedules are matched to the selected student's complete academic profile, and staff schedules are matched to the authenticated staff profile. Timetable grids can be printed or saved as PDF from the browser.

App Settings includes tenant-scoped departments, courses, degrees, years, semesters, academic years and batches, regulations, holidays, subjects, and staff allocation pages. System Settings → Master Data manages metadata definitions and their dropdown values. Staff profiles support login provisioning and experience/education records; student profiles include family, academic, and optional student/parent portal accounts. Student/staff attendance entry, views, reports, personal attendance, grading systems, exam schedules, marks, and student portal exam/marksheet pages are available to roles granted the corresponding pages. Staff attendance defaults to 09:00–16:00; Full Day/Half Day is explicitly selected during entry.

Club Management provides tenant-scoped clubs and multiple faculty coordinators, student membership requests and approvals, published activity registration and review, meeting/activity attendance with Present/Absent/On Duty/Permission statuses and filtered CSV reports, and verified club achievements with supporting files. Staff club tools are limited to assigned clubs; student views use the authenticated or parent-selected student profile and show only published activities/achievements and that student's attendance.

## Access and storage

Navigation is assembled from `roles_pages` and college module assignments; protected API routes check the same page permissions and scope college data by the signed-in user's college. Passwords are stored as bcrypt hashes and sessions use signed HTTP-only cookies. No database credentials are committed to the application.
