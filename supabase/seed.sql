-- =============================================================================
-- AcadHub Development Academic Catalog Seed (Idempotent)
-- Pilot scope: Lagos State University (LASU) -> Computer Science
-- Full-Time and Part-Time programmes strictly isolated with shared canonical
-- courses across 100L-400L and both first/second semesters.
-- =============================================================================

begin;

-- 1. Institutions
insert into public.institutions (slug, name, short_name, is_pilot_active)
values ('lasu', 'Lagos State University', 'LASU', true)
on conflict (slug) do nothing;

-- 2. Departments
insert into public.departments (institution_id, slug, name)
select i.id, 'computer-science', 'Computer Science'
from public.institutions i
where i.slug = 'lasu'
on conflict (institution_id, slug) do nothing;

-- 3. Programmes (strict FT / PT separation)
insert into public.programmes (department_id, slug, name, programme_type)
select d.id, p.slug, p.name, p.programme_type::public.programme_type
from public.departments d
join public.institutions i on i.id = d.institution_id
cross join (
  values
    ('lasu-cs-full-time', 'B.Sc. Computer Science (Full-Time)', 'full_time'),
    ('lasu-cs-part-time', 'B.Sc. Computer Science (Part-Time)', 'part_time')
) as p(slug, name, programme_type)
where i.slug = 'lasu'
  and d.slug = 'computer-science'
on conflict (slug) do nothing;

-- 4. Canonical Courses (shared curriculum backbone across FT & PT)
insert into public.canonical_courses (code, title, description) values
  -- 100L
  ('CSC 101', 'Introduction to Computer Science', 'Foundations of computing, hardware, software, and binary representation.'),
  ('MAT 101', 'Algebra & Trigonometry', 'Set theory, polynomials, matrices, sequences, and trigonometric identities.'),
  ('CSC 112', 'Introduction to Problem Solving & Algorithms', 'Structured decomposition, flowcharts, pseudocode, and basic algorithm design.'),
  ('PHY 102', 'General Physics II (Electricity & Magnetism)', 'Electrostatics, circuits, electromagnetism, and semiconductor fundamentals.'),
  -- 200L
  ('CSC 201', 'Computer Programming I (C / Python)', 'Imperative programming, control flow, functions, arrays, and debugging.'),
  ('CSC 205', 'Discrete Structures', 'Propositional logic, proofs, relations, combinatorics, and graph theory.'),
  ('CSC 212', 'Digital Logic Design', 'Boolean algebra, logic gates, combinational and sequential circuits.'),
  ('CSC 214', 'File Processing & Management', 'Storage media, sequential/indexed files, hashing, and B-tree indexing.'),
  -- 300L
  ('CSC 301', 'Data Structures & Algorithms', 'Linear structures, trees, heaps, graphs, sorting, and complexity analysis.'),
  ('CSC 305', 'Operating Systems', 'Processes, threads, CPU scheduling, synchronization, deadlocks, and virtual memory.'),
  ('CSC 307', 'Database Management Systems', 'Relational model, SQL, normalization, transactions, concurrency, and indexing.'),
  ('CSC 309', 'Systems Analysis & Design', 'Requirements engineering, UML modeling, system architecture, and testing.'),
  ('CSC 311', 'Design & Analysis of Algorithms', 'Divide-and-conquer, dynamic programming, greedy algorithms, and NP-completeness.'),
  -- 400L
  ('CSC 401', 'Organization of Programming Languages', 'Syntax, formal semantics, type systems, runtime environments, and paradigms.'),
  ('CSC 405', 'Artificial Intelligence', 'Search strategies, knowledge representation, planning, and machine learning basics.'),
  ('CSC 411', 'Computer Networks & Security', 'OSI/TCP-IP layers, routing, transport protocols, cryptography, and network defense.'),
  ('CSC 415', 'Software Engineering & Project Management', 'SDLC, agile delivery, quality assurance, risk management, and deployment.')
on conflict (code) do nothing;

-- 5. Programme-Scoped Course Offerings (Full-Time: 100L-400L, First & Second Semester)
insert into public.course_offerings (
  programme_id,
  canonical_course_id,
  slug,
  course_code,
  title,
  academic_level,
  semester,
  units,
  is_suggested_week_one,
  is_official_released
)
select
  p.id,
  cc.id,
  o.slug,
  o.course_code,
  o.title,
  o.academic_level,
  o.semester::public.academic_semester,
  o.units,
  o.is_suggested_week_one,
  true
from public.programmes p
join (
  values
    -- 100L Full-Time
    ('CSC 101', 'csc-101', 'CSC 101', 'Introduction to Computer Science', '100L', 'first', 3, true),
    ('MAT 101', 'mat-101', 'MAT 101', 'Algebra & Trigonometry', '100L', 'first', 3, true),
    ('CSC 112', 'csc-112', 'CSC 112', 'Introduction to Problem Solving & Algorithms', '100L', 'second', 3, true),
    ('PHY 102', 'phy-102', 'PHY 102', 'General Physics II (Electricity & Magnetism)', '100L', 'second', 3, false),
    -- 200L Full-Time
    ('CSC 201', 'csc-201', 'CSC 201', 'Computer Programming I (C / Python)', '200L', 'first', 3, true),
    ('CSC 205', 'csc-205', 'CSC 205', 'Discrete Structures', '200L', 'first', 3, true),
    ('CSC 212', 'csc-212', 'CSC 212', 'Digital Logic Design', '200L', 'second', 3, true),
    ('CSC 214', 'csc-214', 'CSC 214', 'File Processing & Management', '200L', 'second', 2, false),
    -- 300L Full-Time
    ('CSC 301', 'csc-301', 'CSC 301', 'Data Structures & Algorithms', '300L', 'first', 3, true),
    ('CSC 305', 'csc-305', 'CSC 305', 'Operating Systems', '300L', 'first', 3, true),
    ('CSC 307', 'csc-307', 'CSC 307', 'Database Management Systems', '300L', 'second', 3, true),
    ('CSC 309', 'csc-309', 'CSC 309', 'Systems Analysis & Design', '300L', 'second', 3, true),
    ('CSC 311', 'csc-311', 'CSC 311', 'Design & Analysis of Algorithms', '300L', 'second', 3, true),
    -- 400L Full-Time
    ('CSC 401', 'csc-401', 'CSC 401', 'Organization of Programming Languages', '400L', 'first', 3, true),
    ('CSC 405', 'csc-405', 'CSC 405', 'Artificial Intelligence', '400L', 'first', 3, true),
    ('CSC 411', 'csc-411', 'CSC 411', 'Computer Networks & Security', '400L', 'second', 3, true),
    ('CSC 415', 'csc-415', 'CSC 415', 'Software Engineering & Project Management', '400L', 'second', 3, true)
) as o(canonical_code, slug, course_code, title, academic_level, semester, units, is_suggested_week_one)
  on true
join public.canonical_courses cc on cc.code = o.canonical_code
where p.slug = 'lasu-cs-full-time'
on conflict (programme_id, slug) do nothing;

-- 6. Programme-Scoped Course Offerings (Part-Time: 100L-400L, First & Second Semester)
insert into public.course_offerings (
  programme_id,
  canonical_course_id,
  slug,
  course_code,
  title,
  academic_level,
  semester,
  units,
  is_suggested_week_one,
  is_official_released
)
select
  p.id,
  cc.id,
  o.slug,
  o.course_code,
  o.title,
  o.academic_level,
  o.semester::public.academic_semester,
  o.units,
  o.is_suggested_week_one,
  true
from public.programmes p
join (
  values
    -- 100L Part-Time
    ('CSC 101', 'csc-101-pt', 'CSC 101 PT', 'Introduction to Computer Science (Part-Time)', '100L', 'first', 3, true),
    ('MAT 101', 'mat-101-pt', 'MAT 101 PT', 'Foundational Mathematics I (Part-Time)', '100L', 'first', 3, true),
    ('CSC 112', 'csc-112-pt', 'CSC 112 PT', 'Problem Solving & Algorithms (Part-Time)', '100L', 'second', 3, true),
    ('PHY 102', 'phy-102-pt', 'PHY 102 PT', 'Applied Physics II (Part-Time)', '100L', 'second', 3, false),
    -- 200L Part-Time
    ('CSC 201', 'csc-201-pt', 'CSC 201 PT', 'Structured Programming (Part-Time)', '200L', 'first', 3, true),
    ('CSC 205', 'csc-205-pt', 'CSC 205 PT', 'Discrete Mathematics (Part-Time)', '200L', 'first', 3, true),
    ('CSC 212', 'csc-212-pt', 'CSC 212 PT', 'Computer Architecture & Logic (Part-Time)', '200L', 'second', 3, true),
    ('CSC 214', 'csc-214-pt', 'CSC 214 PT', 'File Systems & Data Organization (Part-Time)', '200L', 'second', 2, false),
    -- 300L Part-Time
    ('CSC 301', 'csc-301-pt', 'CSC 301 PT', 'Data Structures (Part-Time)', '300L', 'first', 3, true),
    ('CSC 305', 'csc-305-pt', 'CSC 305 PT', 'Operating Systems Concepts (Part-Time)', '300L', 'first', 3, true),
    ('CSC 307', 'csc-307-pt', 'CSC 307 PT', 'Database Management Systems (Part-Time)', '300L', 'second', 3, true),
    ('CSC 309', 'csc-309-pt', 'CSC 309 PT', 'Systems Analysis & Design (Part-Time)', '300L', 'second', 3, true),
    ('CSC 311', 'csc-311-pt', 'CSC 311 PT', 'Algorithm Design Practice (Part-Time)', '300L', 'second', 3, true),
    -- 400L Part-Time
    ('CSC 401', 'csc-401-pt', 'CSC 401 PT', 'Programming Languages & Compilers (Part-Time)', '400L', 'first', 3, true),
    ('CSC 405', 'csc-405-pt', 'CSC 405 PT', 'Applied Artificial Intelligence (Part-Time)', '400L', 'first', 3, true),
    ('CSC 411', 'csc-411-pt', 'CSC 411 PT', 'Distributed Systems & Networks (Part-Time)', '400L', 'second', 3, true),
    ('CSC 415', 'csc-415-pt', 'CSC 415 PT', 'Software Engineering Practice (Part-Time)', '400L', 'second', 3, true)
) as o(canonical_code, slug, course_code, title, academic_level, semester, units, is_suggested_week_one)
  on true
join public.canonical_courses cc on cc.code = o.canonical_code
where p.slug = 'lasu-cs-part-time'
on conflict (programme_id, slug) do nothing;

-- 7. Representative Course Topics (idempotent without requiring an extra unique constraint)
insert into public.course_topics (canonical_course_id, sort_order, title)
select cc.id, t.sort_order, t.title
from (
  values
    ('CSC 101', 1, 'History & Architecture of Computing Systems'),
    ('CSC 101', 2, 'Number Systems, Binary & Data Representation'),
    ('CSC 112', 1, 'Problem Decomposition & Pseudocode'),
    ('CSC 112', 2, 'Flowcharts, Tracing & Iterative Logic'),
    ('CSC 201', 1, 'Variables, Control Flow & Functions'),
    ('CSC 201', 2, 'Arrays, Pointers & Memory Basics'),
    ('CSC 205', 1, 'Propositional Logic & Mathematical Induction'),
    ('CSC 205', 2, 'Sets, Relations & Graph Fundamentals'),
    ('CSC 301', 1, 'Asymptotic Complexity & Recurrences'),
    ('CSC 301', 2, 'Stacks, Queues & Linked Lists'),
    ('CSC 301', 3, 'Binary Search Trees, Heaps & Graph Traversal'),
    ('CSC 305', 1, 'Processes, Threads & CPU Scheduling'),
    ('CSC 305', 2, 'Concurrency, Semaphores & Deadlock Handling'),
    ('CSC 305', 3, 'Virtual Memory, Paging & Page Replacement'),
    ('CSC 307', 1, 'Relational Model, Keys & SQL Queries'),
    ('CSC 307', 2, 'Functional Dependencies & Normalization (1NF-BCNF)'),
    ('CSC 307', 3, 'ACID Transactions & Indexing'),
    ('CSC 311', 1, 'Divide-and-Conquer & Greedy Algorithms'),
    ('CSC 311', 2, 'Dynamic Programming & Shortest Paths'),
    ('CSC 401', 1, 'Lexical Analysis, Grammars & Parsing'),
    ('CSC 401', 2, 'Type Systems, Scoping & Runtime Activation Records'),
    ('CSC 405', 1, 'Uninformed & Heuristic State-Space Search'),
    ('CSC 405', 2, 'Knowledge Representation & Supervised Learning Basics'),
    ('CSC 411', 1, 'TCP/IP Architecture, Subnetting & Routing'),
    ('CSC 411', 2, 'TLS, Public-Key Cryptography & Web Security')
) as t(canonical_code, sort_order, title)
join public.canonical_courses cc on cc.code = t.canonical_code
where not exists (
  select 1
  from public.course_topics existing
  where existing.canonical_course_id = cc.id
    and existing.sort_order = t.sort_order
);

-- 8. Feature Flags
insert into public.feature_flags (key, enabled, description) values
  ('pilot_free_mode', true, 'Opening LASU CS pilot semester open at ₦0'),
  ('paystack_monthly_checkout', false, 'Enable ₦500/month Paystack Student Plus post-pilot'),
  ('pod_voice_notes', true, 'Compressed voice notes inside Course Pod & 1-to-1 Messages')
on conflict (key) do nothing;

commit;
