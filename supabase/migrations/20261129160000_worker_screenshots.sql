-- The filing worker (role filing_worker) uploads its dry-run screenshots to Storage. Only into the
-- dry-run-screenshots bucket; users read their own through "own photos read" (core schema).
grant usage on schema storage to filing_worker;
grant select on storage.buckets to filing_worker;
grant select, insert, update on storage.objects to filing_worker;

create policy "worker writes dry-run screenshots" on storage.objects for insert to filing_worker
  with check (bucket_id = 'dry-run-screenshots');
create policy "worker replaces dry-run screenshots" on storage.objects for update to filing_worker
  using (bucket_id = 'dry-run-screenshots');
create policy "worker reads dry-run screenshots" on storage.objects for select to filing_worker
  using (bucket_id = 'dry-run-screenshots');
