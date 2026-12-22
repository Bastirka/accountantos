-- Read-only. Run on the explicitly selected AccountantOS environment.
-- Returns only checks and aggregate counts, never names, document paths or file bytes.
-- No storage schema or object mutations are performed.
with bucket as (
  select * from storage.buckets where id='documents'
), docs as (
  select w.user_id,d.value as document
  from public.workspaces w
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(w.payload->'documents')='array'
    then w.payload->'documents' else '[]'::jsonb end
  ) d(value)
), counts as (
  select
    (select count(*) from docs) as registered,
    (select count(*) from storage.objects where bucket_id='documents') as objects,
    (select count(*) from docs d where not exists(
      select 1 from storage.objects o where o.bucket_id='documents' and o.name=d.document->>'storagePath'
    )) as missing_objects,
    (select count(*) from storage.objects o where o.bucket_id='documents' and not exists(
      select 1 from docs d where d.document->>'storagePath'=o.name
    )) as unregistered_objects,
    (select count(*) from docs d where
      coalesce(split_part(d.document->>'storagePath','/',1),'')<>d.user_id::text
      or coalesce(split_part(d.document->>'storagePath','/',2),'')<>coalesce(d.document->>'company','')
      or coalesce(d.document->>'storagePath','') !~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9._-]+$'
      or split_part(d.document->>'storagePath','/',3) in ('.','..')
    ) as invalid_paths
)
select 'documents bucket exists' as check_name, exists(select 1 from bucket) as expected_ok
union all select 'bucket private and restricted to 10 MiB plus JPG/PNG/PDF',
  coalesce((select not public and file_size_limit=10485760
     and cardinality(allowed_mime_types)=3
     and allowed_mime_types @> array['image/jpeg','image/png','application/pdf']::text[] from bucket),false)
union all select 'objects RLS enabled',(select relrowsecurity from pg_class where oid='storage.objects'::regclass)
union all select 'buckets RLS enabled',(select relrowsecurity from pg_class where oid='storage.buckets'::regclass)
union all select 'no Storage policies (server-signed access model)',not exists(
  select 1 from pg_policies where schemaname='storage' and tablename in ('objects','buckets'))
union all select 'registered documents have object metadata',missing_objects=0 from counts
union all select 'registered documents use owner/company paths',invalid_paths=0 from counts
union all select 'unregistered objects reviewed',unregistered_objects=0 from counts;

-- This separate metadata inventory does not prove that the underlying file bytes are retrievable.
with docs as (
  select d.value as document from public.workspaces w
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(w.payload->'documents')='array'
    then w.payload->'documents' else '[]'::jsonb end
  ) d(value)
)
select (select count(*) from docs) as registered_documents,
  (select count(*) from storage.objects where bucket_id='documents') as stored_objects,
  (select count(*) from docs d where not exists(
    select 1 from storage.objects o where o.bucket_id='documents' and o.name=d.document->>'storagePath'
  )) as missing_objects,
  (select count(*) from storage.objects o where o.bucket_id='documents' and not exists(
    select 1 from docs d where d.document->>'storagePath'=o.name
  )) as unregistered_objects;
