begin;
-- Run only in the separate MyGarage database after cloud.sql.
create table public.mg_workshop_docs(id uuid primary key default gen_random_uuid(), request_id uuid not null references public.mg_requests(id), author uuid not null default auth.uid() references auth.users(id), kind text not null check(kind in ('Job card','Quotation','Invoice','Inspection report','Repair status')), reference text not null check(length(reference) between 1 and 100), details text not null check(length(details) between 1 and 10000), amount numeric(14,2) check(amount>=0), created_at timestamptz not null default now(), check(kind not in ('Quotation','Invoice') or amount is not null));
create table public.mg_quote_decisions(document_id uuid primary key references public.mg_workshop_docs(id), owner uuid not null default auth.uid() references auth.users(id), decision text not null check(decision in ('Approved','Declined')), created_at timestamptz not null default now());
alter table public.mg_workshop_docs enable row level security;
alter table public.mg_quote_decisions enable row level security;
revoke all on public.mg_workshop_docs,public.mg_quote_decisions from public,anon,authenticated;
grant select on public.mg_workshop_docs,public.mg_quote_decisions to authenticated;
grant insert(request_id,kind,reference,details,amount) on public.mg_workshop_docs to authenticated;
grant insert(document_id,decision) on public.mg_quote_decisions to authenticated;
create policy docs_read on public.mg_workshop_docs for select to authenticated using(exists(select 1 from public.mg_requests r where r.id=request_id));
create policy docs_write on public.mg_workshop_docs for insert to authenticated with check(author=auth.uid() and exists(select 1 from public.mg_staff where user_id=auth.uid()) and exists(select 1 from public.mg_requests r where r.id=request_id));
create policy decisions_read on public.mg_quote_decisions for select to authenticated using(exists(select 1 from public.mg_workshop_docs d where d.id=document_id));
create policy decisions_write on public.mg_quote_decisions for insert to authenticated with check(owner=auth.uid() and exists(select 1 from public.mg_workshop_docs d join public.mg_requests r on r.id=d.request_id where d.id=document_id and d.kind='Quotation' and r.owner=auth.uid()));
commit;
