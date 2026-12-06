-- Help search for Arnold (decision 0105). Passages of the Help pages with an embedding each. The rows are
-- loaded from supabase/seed/help_chunks.sql (pnpm help:index). Staff only: Help is written for coaches.
create extension if not exists vector with schema extensions;

create table public.help_chunks (
  id bigint generated always as identity primary key,
  slug text not null,
  position integer not null,
  heading text not null,
  body text not null,
  embedding extensions.vector(768) not null
);
alter table public.help_chunks enable row level security;
revoke all on public.help_chunks from anon, authenticated;
grant select on public.help_chunks to authenticated;
create policy help_chunks_staff_read on public.help_chunks for select to authenticated using (private.is_staff());

create or replace function public.match_help_chunks(query_embedding extensions.vector(768), match_count integer default 4)
returns table (slug text, heading text, body text)
language sql stable security invoker set search_path = ''
as $$
  select c.slug, c.heading, c.body
  from public.help_chunks c
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 8);
$$;
revoke execute on function public.match_help_chunks(extensions.vector, integer) from public, anon;
grant execute on function public.match_help_chunks(extensions.vector, integer) to authenticated;
