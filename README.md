# CollegeERP

CollegeERP is a React application with Vercel serverless API routes and a TiDB Cloud (MySQL-compatible) database. It includes initial administrator setup, sign-in, role-based page navigation, user and role management, module/page configuration, course records, and student records.

## Database setup

1. Create a TiDB Cloud cluster and database user.
2. Run [`database/schema.sql`](./database/schema.sql) in the TiDB SQL editor. It creates the required `modules`, `pages`, `roles`, `roles_pages`, and `users` tables, plus `courses` and `students` for the supplied screens. It also seeds the default navigation and the system Administrator role.
3. Configure these environment variables in Vercel (and locally when using Vercel CLI):
   - `DB_HOST`, `DB_PORT` (usually `4000`), `DB_USER`, `DB_PASSWORD`, `DB_NAME`
   - `DB_SSL=true`
   - `SESSION_SECRET`: a private random value of at least 32 characters
4. Import the repository into Vercel and deploy. Vercel builds the React client and exposes the `api/` serverless function.
5. On first visit, create the initial administrator account. There is no default username or password.

## Local development

Install dependencies with `npm install`. Copy `.env.example` to `.env.local` and add your TiDB values, then run `npx vercel dev` to serve both the client and API locally. `npm run dev` starts only the Vite client; API calls require the Vercel development server.

## Access model

Administrators can create roles and select pages for each role. User navigation is assembled from those assignments, and API routes enforce the same page access. The seeded Administrator role is protected from deletion and always has access to every page. Add more modules and pages under **System Settings → Master Data**; use their slugs to connect additional application workflows.

Passwords are stored as bcrypt hashes. Authentication uses a signed, HTTP-only, same-site session cookie. No credentials or database connection values are committed to the application.
