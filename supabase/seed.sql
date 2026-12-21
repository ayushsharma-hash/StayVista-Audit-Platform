-- Bangalore pilot properties. Run after the schema migration.
-- Checklists are not seeded here: sign in as an admin and upload the client workbook
-- from Admin → Checklist.
insert into public.properties (code, name, type, city, locality, manager_name) values
  ('BLR-V-0142', 'Amber Grove Villa', 'villa', 'Bangalore', 'Devanahalli', 'Kiran Gowda'),
  ('BLR-R-0007', 'Riverbend Resort', 'resort', 'Bangalore', 'Kanakapura Road', 'Divya Shetty')
on conflict (code) do nothing;

-- Give the first admin their role (replace the email), after creating the user in
-- Authentication → Users:
-- update public.profiles set role = 'admin', name = 'Your Name' where email = 'you@example.com';
