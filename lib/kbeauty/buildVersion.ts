/**
 * The deploy's build version: the first 12 characters of the commit Vercel
 * built, or "dev" locally. A static `process.env` lookup, so Next inlines it
 * at build time on the server and in the client bundle alike.
 *
 * It keys a deploy's edge-cache entries apart (`&v=` on a read whose answer is
 * cached for hours, Shelf · Track record) and stamps the payload a deploy
 * folded. The route ignores the parameter itself; a client never rejects an
 * answer for carrying another version when its schema matches.
 */
export const BUILD_VERSION: string = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 12);
