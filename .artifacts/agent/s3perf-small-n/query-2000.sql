set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(p_verified_organisation_id => '3714843a-85d2-44ef-9be2-0ac2b494863a'::uuid,
  p_verified_actor_user_id => 'f87e0297-9de0-408a-b48d-6bd344666a6c'::uuid,
  p_verified_session_iat => 1797089179,
  p_verified_session_exp => 1797103589,
  p_verified_credential_epoch => '2026-12-12 00:26:14.971771-03'::timestamptz,
  p_effective_at => '2026-12-12T15:26:28.836722Z',
  p_recorded_cutoff => '2026-12-12T15:26:28.836722Z',
  p_page_size => 1000,
  p_acquisition_id => '2825e18e-ca83-4ba4-968f-6f9412443927') wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,2000,extract(epoch from(ended-started_at))*1000) from finished;
   reset role;