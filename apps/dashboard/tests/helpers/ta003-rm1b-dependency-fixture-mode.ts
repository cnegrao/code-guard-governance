// Isolated Node test process: preserve the default frozen S3C suite and opt in
// to RM-1a plus the exact dependency successor and per-subject closure equality.
process.env.TA003_RM1A_PROJECTION='1';
process.env.TA003_RM1B_DEPENDENCY='1';
