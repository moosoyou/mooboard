/**
 * Test stub for Next.js's `server-only` guard.
 *
 * `server-only` is a build-time poison-pill package: importing it in a module
 * that ends up in a client bundle is a build error. It has no runtime behaviour
 * and is not resolvable under vitest, so any module that imports it was
 * previously untestable — which is why the biopharma tests only cover the
 * helpers deliberately kept free of it.
 *
 * Aliasing it to this empty module (see `vitest.config.ts`) lets the server-side
 * modules be unit-tested directly. It does NOT weaken the real guard: the alias
 * exists only in the vitest resolver, so `next build` still enforces the
 * client/server boundary exactly as before.
 */
export {};
