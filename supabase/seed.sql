-- Seed initial launch pilot: LASU Computer Science (Full-Time & Part-Time separate)
insert into public.institutions (slug, name, short_name, is_pilot_active)
values ('lasu', 'Lagos State University', 'LASU', true)
on conflict (slug) do nothing;

insert into public.departments (institution_id, slug, name)
select id, 'computer-science', 'Computer Science'
from public.institutions where slug = 'lasu'
on conflict (institution_id, slug) do nothing;

insert into public.programmes (department_id, slug, name, programme_type)
select d.id, 'lasu-cs-full-time', 'Computer Science (Full-Time)', 'full_time'
from public.departments d where d.slug = 'computer-science'
on conflict (slug) do nothing;

insert into public.programmes (department_id, slug, name, programme_type)
select d.id, 'lasu-cs-part-time', 'Computer Science (Part-Time)', 'part_time'
from public.departments d where d.slug = 'computer-science'
on conflict (slug) do nothing;

insert into public.canonical_courses (code, title) values
  ('CSC 301', 'Data Structures & Algorithms'),
  ('CSC 305', 'Operating Systems'),
  ('CSC 311', 'Design & Analysis of Algorithms'),
  ('CSC 309', 'Systems Analysis & Design')
on conflict (code) do nothing;

insert into public.feature_flags (key, enabled, description) values
  ('pilot_free_mode', true, 'Opening LASU CS pilot semester open at ₦0'),
  ('paystack_monthly_checkout', false, 'Enable ₦500/month Paystack Student Plus post-pilot'),
  ('pod_voice_notes', true, 'Compressed voice notes inside Course Pod & 1-to-1 Messages')
on conflict (key) do nothing;
