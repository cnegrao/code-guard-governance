// Separate Node test process; the default S3C file still runs the frozen reader
// fixtures without a model. The successor run additionally enforces write-time
// binding and compares every committed fixture graph and admitted read pair.
process.env.TA003_RM1A_PROJECTION='1';
