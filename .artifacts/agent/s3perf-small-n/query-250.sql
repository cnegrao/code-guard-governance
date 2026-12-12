set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(p_verified_organisation_id => '325d108d-92e5-4637-b04a-3a4086868a58'::uuid,
  p_verified_actor_user_id => '7afaf808-7e1e-474c-999f-77b4628495f6'::uuid,
  p_verified_session_iat => 1797078990,
  p_verified_session_exp => 1797093400,
  p_verified_credential_epoch => '2026-12-11 21:36:30.694064-03'::timestamptz,
  p_effective_at => '2026-12-12T12:36:39.785718Z',
  p_recorded_cutoff => '2026-12-12T12:36:39.785718Z',
  p_page_size => 1000,
  p_acquisition_id => '12657045-7a83-4151-847c-5da1771a61b1') wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,250,extract(epoch from(ended-started_at))*1000) from finished;
   reset role;