// The build (scripts/inline-build-version.ts) replaces the compiled module with the release version as a literal, like
// Vite's `define` does for the frontend. It is deliberately not read from the environment, so a running container cannot
// claim another version. The sources have no version: development and tests run without one.
export const BUILD_VERSION: string | undefined = undefined;
