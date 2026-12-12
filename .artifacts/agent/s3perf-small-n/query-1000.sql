set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(p_verified_organisation_id => 'a6af86da-b2d7-4ecb-a586-b33b66aec7a6'::uuid,
  p_verified_actor_user_id => 'cc8ca6e9-b943-4a0b-8378-fad385fba4e9'::uuid,
  p_verified_session_iat => 1797089083,
  p_verified_session_exp => 1797103493,
  p_verified_credential_epoch => '2026-12-12 00:24:41.193045-03'::timestamptz,
  p_effective_at => '2026-12-12T15:24:53.452477Z',
  p_recorded_cutoff => '2026-12-12T15:24:53.452477Z',
  p_page_size => 1000,
  p_acquisition_id => '961460cf-bcbf-468f-ab01-a18069b5f3d3') wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,1000,extract(epoch from(ended-started_at))*1000) from finished;
   reset role;