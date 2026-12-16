create extension if not exists pgcrypto;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address_line_1 text not null default '',
  address_line_2 text not null default '',
  location text not null default '',
  country text not null default '',
  state text not null default '',
  district text not null default '',
  pin_code text not null default '',
  mobile_no text not null default '',
  email text not null,
  contact_person text not null default '',
  contact_no text not null default '',
  gst text not null default '',
  pan text not null default '',
  msme text not null default '',
  modules text[] not null default '{}',
  logo text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  code text not null unique,
  name text not null,
  address_line_1 text not null default '',
  address_line_2 text not null default '',
  location text not null default '',
  country text not null default '',
  state text not null default '',
  district text not null default '',
  pin_code text not null default '',
  mobile_no text not null default '',
  email text not null,
  contact_person text not null default '',
  contact_no text not null default '',
  gst text not null default '',
  pan text not null default '',
  msme text not null default '',
  modules text[] not null default '{}',
  logo text not null default '',
  is_active boolean not null default true,
  license_valid_from date,
  license_valid_to date,
  created_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role_key text not null,
  college_id uuid references public.colleges(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (college_id, role_key)
);

create unique index roles_global_key on public.roles(role_key) where college_id is null;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null check (role in ('super_admin', 'college_admin', 'teacher', 'student')),
  role_id uuid references public.roles(id) on delete set null,
  college_id uuid references public.colleges(id) on delete set null,
  class_name text,
  section text,
  created_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table public.page_catalog (
  module_id uuid not null references public.modules(id) on delete cascade,
  page_name text not null,
  primary key (module_id, page_name)
);

create table public.module_pages (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  page_name text not null,
  unique (module_id, page_name),
  foreign key (module_id, page_name) references public.page_catalog(module_id, page_name) on delete cascade
);

create table public.role_pages (
  role_id uuid not null references public.roles(id) on delete cascade,
  module_id uuid not null,
  page_name text not null,
  primary key (role_id, module_id, page_name),
  foreign key (module_id, page_name) references public.module_pages(module_id, page_name) on delete cascade
);

create table public.period_timings (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id) on delete cascade,
  name text not null,
  from_time time not null,
  to_time time not null,
  created_at timestamptz not null default now(),
  check (from_time < to_time)
);

create table public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id) on delete cascade,
  academic_year text not null,
  class_name text not null,
  section text not null,
  day text not null check (day in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
  period_id uuid not null references public.period_timings(id) on delete cascade,
  subject text not null,
  teacher text not null,
  created_at timestamptz not null default now(),
  unique (college_id, academic_year, class_name, section, day, period_id)
);

create index colleges_organization_id_idx on public.colleges(organization_id);
create index timetable_class_idx on public.timetable_entries(college_id, academic_year, class_name, section);
create index timetable_teacher_idx on public.timetable_entries(college_id, teacher);

insert into public.modules(name) values
  ('System Settings'), ('App Settings'), ('Students'), ('Staff'), ('Student Attendance'),
  ('Staff Attendance'), ('Activities'), ('Club'), ('Exams'), ('Time Table'),
  ('Semester Management'), ('Lab Records'), ('Exam Cell'), ('Student Portal'), ('Staff Portal')
on conflict (name) do nothing;

insert into public.page_catalog(module_id, page_name)
select m.id, p.page_name
from (values
  ('System Settings', 'Roles'), ('System Settings', 'Users'), ('System Settings', 'Master Data'),
  ('App Settings', 'Department'), ('App Settings', 'Course'), ('App Settings', 'Degree'), ('App Settings', 'Year'), ('App Settings', 'Semester'), ('App Settings', 'Subjects'), ('App Settings', 'Staff Subject Allocation'), ('App Settings', 'Staff Sem Allocation'),
  ('Students', 'Add Student'), ('Students', 'Students'), ('Students', 'View Students'),
  ('Staff', 'Add Staff'), ('Staff', 'Staffs'),
  ('Student Attendance', 'Attendance Entry'), ('Student Attendance', 'Attendance View'), ('Student Attendance', 'Attendance Monthly View'),
  ('Staff Attendance', 'Attendance Entry'), ('Staff Attendance', 'Attendance View'), ('Staff Attendance', 'Attendance Monthly View'), ('Staff Attendance', 'Attendance to Biometric Record'),
  ('Activities', 'Assignment'), ('Activities', 'Activity'), ('Activities', 'Notes'),
  ('Club', 'Clubs'), ('Club', 'Club Attendance'), ('Club', 'Club Activity'), ('Club', 'Club Achievements'),
  ('Exams', 'Exams'), ('Exams', 'Exam Schedule'), ('Exams', 'Mark Entry'), ('Exams', 'Mark Sheet'),
  ('Time Table', 'Period Timings'), ('Time Table', 'Time Table'), ('Time Table', 'View Time Table'), ('Time Table', 'Staff Time Table'),
  ('Semester Management', 'Semester Subject Allocation'), ('Semester Management', 'Student Management'),
  ('Lab Records', 'Lab Content'), ('Lab Records', 'Student Lab Allocation'), ('Lab Records', 'Lab Printout'),
  ('Exam Cell', 'University Exams'), ('Exam Cell', 'Rooms'), ('Exam Cell', 'Room Allocation'), ('Exam Cell', 'Seating Print'), ('Exam Cell', 'Internal and External Allocation'), ('Exam Cell', 'Expense Calculation'),
  ('Student Portal', 'My Attendance'), ('Student Portal', 'My Time Table'), ('Student Portal', 'My Marksheet'), ('Student Portal', 'My Exam Timetable'), ('Student Portal', 'My Assignments'), ('Student Portal', 'My Notes'), ('Student Portal', 'My Clubs'), ('Student Portal', 'My Club Activities'), ('Student Portal', 'Notifications'), ('Student Portal', 'Teacher Message'),
  ('Staff Portal', 'My Attendance'), ('Staff Portal', 'My Time Table'), ('Staff Portal', 'Assign Marks'), ('Staff Portal', 'Student Attendance'), ('Staff Portal', 'My Exam Timetable'), ('Staff Portal', 'Assign Assignments'), ('Staff Portal', 'Assign Notes'), ('Staff Portal', 'My Clubs'), ('Staff Portal', 'My Club Activities'), ('Staff Portal', 'Notifications'), ('Staff Portal', 'Student Message')
) as p(module_name, page_name)
join public.modules m on m.name = p.module_name
on conflict do nothing;

insert into public.module_pages(module_id, page_name)
select module_id, page_name from public.page_catalog
on conflict (module_id, page_name) do nothing;

insert into public.roles(name, role_key)
values ('Super Admin', 'super_admin'), ('College Admin', 'college_admin'), ('Teacher', 'teacher'), ('Student', 'student')
on conflict do nothing;

insert into public.role_pages(role_id, module_id, page_name)
select r.id, mp.module_id, mp.page_name
from public.roles r
cross join public.module_pages mp
where r.role_key = 'super_admin' and r.college_id is null
on conflict do nothing;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin'
  );
$$;

create or replace function public.current_college_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.college_id from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.password_is_current()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true';
$$;

create or replace function public.set_module_pages(p_module_id uuid, p_page_names text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Only a super administrator can manage module pages.';
  end if;
  if not exists (select 1 from public.modules where id = p_module_id) then
    raise exception 'Module was not found.';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_page_names, '{}'::text[])) requested(page_name)
    where not exists (
      select 1 from public.page_catalog catalog
      where catalog.module_id = p_module_id and catalog.page_name = requested.page_name
    )
  ) then
    raise exception 'One or more pages do not belong to this module.';
  end if;

  delete from public.module_pages
  where module_id = p_module_id
    and not (page_name = any(coalesce(p_page_names, '{}'::text[])));

  insert into public.module_pages(module_id, page_name)
  select p_module_id, requested.page_name
  from unnest(coalesce(p_page_names, '{}'::text[])) requested(page_name)
  on conflict (module_id, page_name) do nothing;
end;
$$;

revoke all on function public.set_module_pages(uuid, text[]) from public;
grant execute on function public.set_module_pages(uuid, text[]) to authenticated;

create or replace function public.set_record_college_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.college_id is null and not public.is_super_admin() then
    new.college_id := public.current_college_id();
  end if;
  return new;
end;
$$;

create trigger period_timings_set_college
before insert on public.period_timings
for each row execute function public.set_record_college_id();

create trigger timetable_entries_set_college
before insert on public.timetable_entries
for each row execute function public.set_record_college_id();

grant select, insert, update, delete on public.organizations, public.colleges, public.profiles,
  public.roles, public.role_pages, public.period_timings, public.timetable_entries to authenticated;
grant select on public.modules, public.page_catalog, public.module_pages to authenticated;

alter table public.organizations enable row level security;
alter table public.colleges enable row level security;
alter table public.roles enable row level security;
alter table public.profiles enable row level security;
alter table public.modules enable row level security;
alter table public.page_catalog enable row level security;
alter table public.module_pages enable row level security;
alter table public.role_pages enable row level security;
alter table public.period_timings enable row level security;
alter table public.timetable_entries enable row level security;

create policy "Organizations visible to super admins and their colleges"
on public.organizations for select to authenticated
using (
  public.is_super_admin()
  or (
    public.password_is_current()
    and exists (select 1 from public.colleges c where c.organization_id = organizations.id and c.id = public.current_college_id())
  )
);
create policy "Super admins manage organizations"
on public.organizations for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Colleges visible to their users"
on public.colleges for select to authenticated
using (public.is_super_admin() or (public.password_is_current() and id = public.current_college_id()));
create policy "Super admins manage colleges"
on public.colleges for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Users read own profile or super admin reads all"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_super_admin());
create policy "Super admins manage profiles"
on public.profiles for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Authenticated users read modules" on public.modules for select to authenticated using (true);
create policy "Super admins manage modules" on public.modules for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy "Authenticated users read page catalog" on public.page_catalog for select to authenticated using (true);
create policy "Super admins manage page catalog" on public.page_catalog for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy "Authenticated users read module pages" on public.module_pages for select to authenticated using (true);
create policy "Super admins manage module pages" on public.module_pages for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Users read applicable roles"
on public.roles for select to authenticated
using (
  public.is_super_admin()
  or (
    public.password_is_current()
    and (college_id = public.current_college_id() or id in (select p.role_id from public.profiles p where p.id = auth.uid()))
  )
);
create policy "Super admins manage roles"
on public.roles for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Users read applicable role pages"
on public.role_pages for select to authenticated
using (
  public.is_super_admin()
  or (
    public.password_is_current()
    and (
      role_id in (select r.id from public.roles r where r.college_id = public.current_college_id())
      or role_id in (select p.role_id from public.profiles p where p.id = auth.uid())
    )
  )
);
create policy "Super admins manage role pages"
on public.role_pages for all to authenticated
using (public.is_super_admin()) with check (public.is_super_admin());

create policy "Users read their college periods"
on public.period_timings for select to authenticated
using (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id()));
create policy "Admins manage their college periods"
on public.period_timings for all to authenticated
using (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'college_admin')))
with check (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'college_admin')));

create policy "Users read their college timetable"
on public.timetable_entries for select to authenticated
using (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id()));
create policy "Admins manage their college timetable"
on public.timetable_entries for all to authenticated
using (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'college_admin')))
with check (public.is_super_admin() or (public.password_is_current() and college_id = public.current_college_id() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'college_admin')));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('college-logos', 'college-logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "Public can view college logos"
on storage.objects for select
using (bucket_id = 'college-logos');
create policy "Super admins upload college logos"
on storage.objects for insert to authenticated
with check (bucket_id = 'college-logos' and public.is_super_admin());
create policy "Super admins update college logos"
on storage.objects for update to authenticated
using (bucket_id = 'college-logos' and public.is_super_admin())
with check (bucket_id = 'college-logos' and public.is_super_admin());
