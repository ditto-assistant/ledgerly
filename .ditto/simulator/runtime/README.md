# runtime/ (vendored)

`core.ts`, `server.ts`, `browser.ts` and `next.ts` implement the Ditto
simulator runtime: the `window.__dittoSim` v1 control API, the router, the
clock and RNG shims, and the Next.js plugin. They are meant to come from
`@heyditto/sim-runtime`, which is being extracted from ditto-app's simulator.
Until that package is published, this folder is the single vendoring step.

To upgrade, replace this folder with the package's files (or depend on the
package and point the four imports in `next/`, `seams/`, `routes/` and
`scripts/` at it). Do not edit these files by hand. App-specific code
belongs in `world/`, `routes/`, `seams/` and `next/`.
