# Core benchmark
From repository root: pnpm --filter @nanostate/core run bench
Builds core and runs five measured repetitions per scenario, with warmup and explicit GC between repetitions. Output: packages/core/benchmark-results/core.json. Counts are API operations, not React renders. No comparison with other libraries is implied.
