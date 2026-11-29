-- Executable invariants for the disposable migration fixture, run as service_role.
set role service_role;

do $$
declare
  v_target uuid := '22222222-2222-4222-8222-222222222222';
  v_source uuid := '33333333-3333-4333-8333-333333333333';
  v_retry_source uuid := '33333333-3333-4333-8333-333333333334';
  v_reclaim_source uuid := '33333333-3333-4333-8333-333333333335';
  v_pause_source uuid := '33333333-3333-4333-8333-333333333338';
  v_version_source uuid := '33333333-3333-4333-8333-333333333336';
  v_dead_source uuid := '33333333-3333-4333-8333-333333333337';
  v_legacy_source uuid := '33333333-3333-4333-8333-333333333340';
  v_legacy_id uuid;
  v_id uuid;
  v_again uuid;
  v_row public.airtable_sync_outbox;
  v_attempts integer;
  v_count integer;
  v_next timestamptz;
  v_event_type text;
  v_schema_version integer;
  v_error_code text;
  v_provider_latency integer;
begin
  if has_table_privilege('anon', 'public.airtable_sync_outbox', 'SELECT')
     or has_table_privilege('authenticated', 'public.airtable_sync_outbox', 'INSERT')
     or has_table_privilege('anon', 'public.airtable_sync_attempts', 'SELECT')
     or has_table_privilege('authenticated', 'public.airtable_sync_redrives', 'INSERT') then
    raise exception 'browser roles unexpectedly have N07 queue privileges';
  end if;
  if has_function_privilege('anon', 'public.n07_enqueue_airtable_mirror(text,uuid,text,uuid,text,text,jsonb)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.n07_claim_airtable_mirror_batch(text,integer,integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.n07_redrive_airtable_mirror_job(uuid,text,text)', 'EXECUTE') then
    raise exception 'browser roles unexpectedly have N07 RPC privileges';
  end if;

  select (public.n07_enqueue_airtable_mirror(
    'n07-test-idempotency-0001', v_target, 'applications', v_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_source::text, 'Backend State', 'READY'))
  )).id into v_id;
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-idempotency-0001', v_target, 'applications', v_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_source::text, 'Backend State', 'READY'))
  )).id into v_again;
  if v_id is null or v_id <> v_again then
    raise exception 'idempotent enqueue did not return the original durable job';
  end if;
  select event_type, schema_version into v_event_type, v_schema_version
    from public.airtable_sync_outbox where id = v_id;
  if v_event_type <> 'airtable.mirror.upserted' or v_schema_version <> 1 then
    raise exception 'versioned event contract was not persisted';
  end if;
  select count(*) into v_count from public.airtable_sync_outbox where idempotency_key = 'n07-test-idempotency-0001';
  if v_count <> 1 then raise exception 'idempotent enqueue created duplicate rows'; end if;

  -- A regenerated idempotency key for the same logical source version must
  -- resolve to the same durable event ID.
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-idempotency-alt-0001', v_target, 'applications', v_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_source::text, 'Backend State', 'READY'))
  )).id into v_again;
  if v_again <> v_id then
    raise exception 'same source version with another key created a duplicate event';
  end if;

  begin
    perform public.n07_enqueue_airtable_mirror(
      'n07-test-version-conflict-0001', v_target, 'applications', v_source, '1',
      'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_source::text, 'Backend State', 'DIFFERENT'))
    );
    raise exception 'different payload for same source version unexpectedly succeeded';
  exception when unique_violation then null;
  end;

  begin
    perform public.n07_enqueue_airtable_mirror(
      'n07-test-idempotency-0001', v_target, 'applications', v_source, '1',
      'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_source::text, 'Backend State', 'DIFFERENT'))
    );
    raise exception 'idempotency key aliasing unexpectedly succeeded';
  exception when unique_violation then null;
  end;

  begin
    perform public.n07_enqueue_airtable_mirror(
      'n07-test-sensitive-field-0001', v_target, 'applications', v_retry_source, '1',
      'UPSERT_MIRROR', '{"fields":{"email":"private@example.invalid"}}'::jsonb
    );
    raise exception 'sensitive field was unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.n07_enqueue_airtable_mirror(
      'n07-test-target-source-0001', v_target, 'candidate_documents', v_retry_source, '1',
      'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_retry_source::text, 'Backend State', 'READY'))
    );
    raise exception 'source table mismatch was unexpectedly accepted';
  exception when invalid_parameter_value then null;
  end;

  -- Wrong lease owner cannot finalize; authorized owner can schedule a Retry-After.
  select * into v_row from public.n07_claim_airtable_mirror_batch('worker-a', 10, 300)
    where id = v_id;
  if v_row.id is null or v_row.status <> 'LOCKED' or v_row.locked_by <> 'worker-a' then
    raise exception 'queue claim did not atomically lock the event';
  end if;
  begin
    perform public.n07_finish_airtable_mirror_job(v_id, 'worker-b', true);
    raise exception 'wrong lease owner unexpectedly finalized a job';
  exception when insufficient_privilege then null;
  end;

  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'worker-a', false, 'RATE_LIMIT', 'Rate limit; retry scheduled', 429,
    null, true, 120
  );
  if v_row.status <> 'PENDING' or v_row.locked_by is not null or v_row.lease_expires_at is not null then
    raise exception 'retry failure did not release lease into PENDING';
  end if;
  if v_row.next_attempt_at < now() + interval '119 seconds'
     or v_row.next_attempt_at > now() + interval '121 seconds' then
    raise exception 'Retry-After value was not respected';
  end if;
  select count(*) into v_count from public.airtable_sync_attempts where outbox_id = v_id;
  if v_count <> 1 then raise exception 'attempt history did not persist the first attempt'; end if;

  update public.airtable_sync_outbox set next_attempt_at = now() - interval '1 second' where id = v_id;
  select * into v_row from public.n07_claim_airtable_mirror_batch('worker-b', 10, 300)
    where id = v_id;
  if v_row.id is null or v_row.attempts <> 2 then raise exception 'retry did not increment attempt count'; end if;
  update public.airtable_sync_attempts
     set provider_latency_ms = 42
   where outbox_id = v_id
     and attempt_no = v_row.attempts
     and worker_ref = 'worker-b'
     and status = 'PROCESSING';
  select count(*) into v_count from public.airtable_sync_attempts
   where outbox_id = v_id and attempt_no = v_row.attempts and provider_latency_ms = 42;
  if v_count <> 1 then raise exception 'provider latency metric was not stored against the active attempt'; end if;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'worker-b', true, null, null, 200, 'recBBBBBBBBBBBBBB', true, null
  );
  if v_row.status <> 'COMPLETED' or v_row.airtable_record_id <> 'recBBBBBBBBBBBBBB' then
    raise exception 'successful finalization did not persist stable external mapping';
  end if;
  select count(*) into v_count from public.airtable_sync_attempts where outbox_id = v_id and status = 'DELIVERED';
  if v_count <> 1 then raise exception 'delivery attempt audit was not finalized'; end if;
  select max_provider_latency_ms into v_provider_latency
    from public.airtable_sync_attempt_health_view
   where status = 'DELIVERED' and error_code is null;
  if v_provider_latency <> 42 then raise exception 'provider latency was not exposed in the service health view'; end if;
  select delivered_count into v_count from public.airtable_sync_outbox_health_view;
  if v_count < 1 then raise exception 'successful delivery count was not exposed by the service health view'; end if;

  -- A crashed worker's lease can be reclaimed; the old worker cannot overwrite it.
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-lease-reclaim-0001', v_target, 'applications', v_reclaim_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_reclaim_source::text, 'Backend State', 'READY'))
  )).id into v_id;
  select * into v_row from public.n07_claim_airtable_mirror_batch('worker-old', 1, 300)
    where id = v_id;
  if v_row.id is null then raise exception 'first worker failed to claim reclaim job'; end if;
  update public.airtable_sync_outbox
     set lease_expires_at = now() - interval '1 second', next_attempt_at = now() - interval '1 second'
   where id = v_id;
  select * into v_row from public.n07_claim_airtable_mirror_batch('worker-new', 1, 300)
    where id = v_id;
  if v_row.id is null or v_row.locked_by <> 'worker-new' or v_row.attempts <> 2 then
    raise exception 'expired lease was not reclaimed by the second worker';
  end if;
  begin
    perform public.n07_finish_airtable_mirror_job(v_id, 'worker-old', true);
    raise exception 'expired worker unexpectedly finalized a reclaimed job';
  exception when insufficient_privilege then null;
  end;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'worker-new', true, null, null, 200, 'recCCCCCCCCCCCCCC', true, null
  );
  if v_row.status <> 'COMPLETED' then raise exception 'current lease owner could not finalize reclaimed job'; end if;

  -- Pausing a destination leaves jobs pending; they are not claimed and burned into the DLQ.
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-destination-pause-0001', v_target, 'applications', v_pause_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_pause_source::text, 'Backend State', 'READY'))
  )).id into v_id;
  update public.airtable_sync_targets set is_active = false where id = v_target;
  select count(*) into v_count from public.n07_claim_airtable_mirror_batch('paused-worker', 10, 300) where id = v_id;
  if v_count <> 0 then raise exception 'paused destination still claimed outbox events'; end if;
  select status into v_event_type from public.airtable_sync_outbox where id = v_id;
  if v_event_type <> 'PENDING' then raise exception 'paused destination changed queued state'; end if;
  update public.airtable_sync_targets set is_active = true where id = v_target;
  select * into v_row from public.n07_claim_airtable_mirror_batch('resumed-worker', 10, 300) where id = v_id;
  if v_row.id is null or v_row.status <> 'LOCKED' then raise exception 'resumed destination did not release pending work'; end if;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'resumed-worker', true, null, null, 200, 'recEEEEEEEEEEEEEE', true, null
  );
  if v_row.status <> 'COMPLETED' then raise exception 'resumed target job failed to complete'; end if;

  -- Older entity versions are superseded before a worker can deliver them.
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-version-0001', v_target, 'applications', v_version_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_version_source::text, 'Backend State', 'OLD'))
  )).id into v_id;
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-version-0002', v_target, 'applications', v_version_source, '2',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_version_source::text, 'Backend State', 'NEW'))
  )).id into v_again;
  select * into v_row from public.n07_claim_airtable_mirror_batch('version-worker', 1, 300)
    where id = v_id;
  if v_row.id is null then raise exception 'old version was not claimable for superseding check'; end if;
  select * into v_row from public.n07_supersede_stale_airtable_mirror_job(v_id, 'version-worker');
  if v_row.id <> v_id or v_row.status <> 'SUPERSEDED' then
    raise exception 'older entity version was not marked SUPERSEDED';
  end if;
  select * into v_row from public.n07_claim_airtable_mirror_batch('version-worker', 1, 300)
    where id = v_again;
  if v_row.id is null or v_row.source_version_order <= 1 then raise exception 'new source version did not remain eligible'; end if;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_again, 'version-worker', true, null, null, 200, 'recDDDDDDDDDDDDDD', true, null
  );
  if v_row.status <> 'COMPLETED' then raise exception 'newer entity version failed to complete'; end if;

  -- Permanent failure dead-letters; audited redrive preserves event ID and idempotency key.
  select (public.n07_enqueue_airtable_mirror(
    'n07-test-dead-letter-0001', v_target, 'applications', v_dead_source, '1',
    'UPSERT_MIRROR', jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_dead_source::text, 'Backend State', 'READY'))
  )).id into v_id;
  select * into v_row from public.n07_claim_airtable_mirror_batch('dead-worker', 1, 300)
    where id = v_id;
  if v_row.id is null then raise exception 'dead-letter job was not claimed'; end if;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'dead-worker', false, 'VALIDATION', 'Provider validation rejected event', 422, null, false, null
  );
  if v_row.status <> 'DEAD_LETTER' then raise exception 'permanent failure did not dead-letter'; end if;
  v_attempts := v_row.attempts;
  update public.airtable_sync_outbox
     set created_at = now() - interval '8 days'
   where id = v_id;
  select * into v_row from public.n07_redrive_airtable_mirror_job(
    v_id, 'test-operator-1', 'manual retry after approved remediation'
  );
  if v_row.status <> 'PENDING'
     or v_row.attempts <> v_attempts
     or v_row.max_attempts <> 10
     or v_row.created_at > now() - interval '7 days'
     or v_row.delivery_window_started_at < now() - interval '1 minute' then
    raise exception 'redrive did not preserve original creation time and open a new bounded delivery window';
  end if;
  select count(*) into v_count from public.airtable_sync_redrives where outbox_id = v_id;
  if v_count <> 1 then raise exception 'redrive did not produce an audit record'; end if;
  select count(*) into v_count from public.airtable_sync_outbox where id = v_id and idempotency_key = 'n07-test-dead-letter-0001';
  if v_count <> 1 then raise exception 'redrive changed event identity or idempotency key'; end if;
  select * into v_row from public.n07_claim_airtable_mirror_batch('redrive-worker', 1, 300) where id = v_id;
  if v_row.id is null or v_row.attempts <> v_attempts + 1 then
    raise exception 'redriven event could not create a new monotonically numbered attempt';
  end if;
  select * into v_row from public.n07_finish_airtable_mirror_job(
    v_id, 'redrive-worker', true, null, null, 200, 'recFFFFFFFFFFFFFF', true, null
  );
  if v_row.status <> 'COMPLETED' then raise exception 'redriven event failed to complete'; end if;

  -- Legacy events without version ordering are preserved but quarantined.
  insert into public.airtable_sync_outbox
    (idempotency_key, sync_target_id, source_table, source_record_id, operation, payload, status, attempts, next_attempt_at, created_at)
  values
    ('n07-test-legacy-unversioned-0001', v_target, 'applications', v_legacy_source, 'UPSERT_MIRROR',
     jsonb_build_object('fields', jsonb_build_object('Backend Application ID', v_legacy_source::text, 'Backend State', 'READY')),
     'PENDING', 0, now(), now())
  returning id into v_legacy_id;
  select count(*) into v_count
    from public.n07_claim_airtable_mirror_batch('legacy-worker', 10, 300)
   where id = v_legacy_id;
  if v_count <> 0 then raise exception 'legacy unversioned event was externally claimable'; end if;
  select status, error_code into v_event_type, v_error_code
    from public.airtable_sync_outbox where id = v_legacy_id;
  if v_event_type <> 'DEAD_LETTER' or v_error_code <> 'SOURCE_VERSION_MISSING' then
    raise exception 'legacy unversioned event was not quarantined with a safe reason';
  end if;

  raise notice 'N07 outbox lifecycle integration invariants passed';
end $$;

reset role;
