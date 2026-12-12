set role service_role;
   EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON)
   with started as materialized(select clock_timestamp() started_at),
   acquired as materialized(select gov_repo.hub_read_tenant_support_v1(p_verified_organisation_id => '193d54e3-7555-408c-b39c-01eb7c633502'::uuid,
  p_verified_actor_user_id => 'a44eedf3-1dcd-4520-a2c7-24210c68ebfe'::uuid,
  p_verified_session_iat => 1797079030,
  p_verified_session_exp => 1797093440,
  p_verified_credential_epoch => '2026-12-11 21:37:10.767385-03'::timestamptz,
  p_effective_at => '2026-12-12T12:37:20.375784Z',
  p_recorded_cutoff => '2026-12-12T12:37:20.375784Z',
  p_page_size => 1000,
  p_acquisition_id => '3c5a8abc-a1c9-4abf-a670-1037fb57dba4') wire,started_at from started),
   finished as materialized(select wire,started_at,clock_timestamp() ended from acquired)
   select pg_temp.check_wire(wire,500,extract(epoch from(ended-started_at))*1000) from finished;
   reset role;