-- Properties can be a villa, a resort, or a residency.
alter table public.properties drop constraint if exists properties_type_check;
alter table public.properties add constraint properties_type_check check (type in ('villa', 'resort', 'residency'));
