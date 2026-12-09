/**
 * Public path the app is served from. GitHub Pages serves a project site at
 * https://<user>.github.io/<repo>/, so the default is this repo's name. Set PULSE_BASE
 * (e.g. to "/my-fork/" or "/") to build for another path; the Pages workflow sets it
 * from the repository name. Read by vite.config.ts and by the browser scripts and tests.
 */
export const PAGES_BASE = process.env.PULSE_BASE ?? '/wearable-explorer/'
