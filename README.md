# CollegeERP

CollegeERP is a React + TypeScript campus administration starter. It uses Supabase for PostgreSQL, authentication, and logo storage, and is configured for Vercel hosting.

## Run locally

```powershell
npm install
npm run dev
```

The app requires Supabase credentials to sign in. It does not provide a role selector or a demo-login bypass.

## Supabase setup

1. Create a Supabase project and copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`.
3. Link the Supabase CLI to the project and apply the database migration:

   ```powershell
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

   The migration is in `supabase/migrations/20261216000000_initial_schema.sql`.
4. Create an Auth user for the first super administrator in the Supabase dashboard. In the SQL editor, assign that user the seeded Super Admin role:

   ```sql
   insert into public.profiles (id, full_name, role, role_id)
   values (
     'AUTH_USER_UUID',
     'Super Administrator',
     'super_admin',
     (select id from public.roles where role_key = 'super_admin' and college_id is null)
   );
   ```

5. Deploy the college-admin provisioning and temporary-password functions, and set the initial-password secret:

   ```powershell
   supabase functions deploy create-college-admin
   supabase functions deploy change-own-password
   supabase secrets set COLLEGE_INITIAL_PASSWORD=admin@123
   ```

   The password is configured as a Supabase secret, not shipped in the frontend. A newly provisioned college admin signs in with username `admin.<college-code>` and must change the temporary password before accessing campus data. The change is enforced by an authenticated Edge Function and database row-level security. Choose a strong temporary value for production and rotate it as needed.

The database migration seeds the complete menu/page catalog and the global roles. College creation provisions an `Administration` role and assigns the pages belonging to the college's selected modules. The super-admin screens are limited to **Organizations**, **College**, and **Modules**. Other menu entries are navigation placeholders for later implementation.

## Deploy to Vercel

Import this project into Vercel (or run `npx vercel`) and configure these project environment variables for **Production**, and for **Preview/Development** if those deployments are used:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Vercel uses `npm run build`, publishes `dist`, and applies the SPA rewrite in `vercel.json`. Never put the Supabase service-role key in Vercel's `VITE_*` variables or in browser code.

Vite embeds `VITE_*` values at build time. After adding or changing either value in Vercel, redeploy the project so a new frontend build includes them. If the sign-in page says Supabase is not configured, check the exact variable names above and confirm they are enabled for the deployment environment.

## Implemented screens

- Organization and college list/search (25 records per page), create, and edit forms.
- Module list and page assignments.
- Period timing create/edit and class timetable create/edit.
- Class and staff weekly timetable views, plus student and teacher portal timetable defaults.
- Collapsible sidebar, role-based menus, and authenticated sign-in.

Run `npm run build` and `npm run lint` to validate the frontend.
