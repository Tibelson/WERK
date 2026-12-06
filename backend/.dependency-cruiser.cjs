/**
 * Module boundary enforcement.
 *
 * ADR-001 §10: "A module accesses only its own tables. Cross-module reads go
 * through the owning module's exported functions. Enforce this with a lint rule
 * in CI." Without this, the folders stay separate while the code quietly
 * couples — which is the exact failure mode the ADR warns about.
 *
 * Run: npm run lint:boundaries
 */
module.exports = {
  forbidden: [
    {
      name: 'no-cross-module-internals',
      comment:
        "A module's public API is modules/<name>/index.ts. Importing another " +
        "module's use-cases, repo or types directly couples them and bypasses " +
        'its validation and authorisation rules.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/([^/]+)/(?!index\\.ts$)',
        pathNot: '^src/modules/$1/',
      },
    },
    {
      name: 'channels-have-no-sql',
      comment:
        'Channels (http, ussd, sms, sync) are adapters. Business rules and SQL ' +
        'live in modules, so every channel calls the same use case ' +
        '(AGENTS.md rule 3).',
      severity: 'error',
      from: { path: '^src/channels/' },
      to: { path: '^src/modules/[^/]+/(repo|types)\\.ts$' },
    },
    {
      name: 'only-repos-touch-the-pool',
      comment:
        'Only a repo (or the platform layer itself) may import the database ' +
        'pool. A use case receives a Tx; reaching for the pool directly escapes ' +
        'the surrounding transaction and breaks the slot check.',
      severity: 'error',
      from: {
        path: '^src/modules/',
        pathNot: '^src/modules/[^/]+/repo\\.ts$',
      },
      to: { path: '^src/platform/db/pool\\.ts$' },
    },
    {
      name: 'platform-does-not-import-modules',
      comment:
        'The platform layer is infrastructure. If it depends on a business ' +
        'module the dependency is inverted and the module can no longer be ' +
        'tested or moved on its own.',
      severity: 'error',
      from: { path: '^src/platform/', pathNot: '\\.test\\.ts$|^src/platform/__tests__/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'no-circular',
      comment: 'Circular dependencies make initialisation order undefined.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      comment: 'Dead file: nothing imports it and it is not an entry point.',
      severity: 'warn',
      from: {
        orphan: true,
        pathNot: [
          '\\.d\\.ts$',
          '^src/main\\.ts$',
          '^src/test/',
          '\\.config\\.(ts|mts|cjs)$',
          // Reached only through `import type`, which is erased at compile
          // time and so never registers as a runtime dependency. These are
          // interface definitions, not dead code.
          '^src/modules/[^/]+/types\\.ts$',
          '^src/platform/providers/index\\.ts$',
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '__tests__|\\.test\\.ts$' },
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      extensions: ['.ts', '.js'],
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
