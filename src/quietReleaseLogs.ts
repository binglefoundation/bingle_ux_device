// React Native 0.87 passes console output to the iOS system log in release
// builds, marked public. Anything below an error is an info entry: kept in
// memory only, but readable live from a connected computer. Drop everything
// below a warning there. index.js imports this before anything else.
export function quietReleaseLogs(isDev: boolean): void {
  if (isDev) {
    return;
  }
  const drop = () => {};
  console.log = drop;
  console.info = drop;
  console.debug = drop;
  console.trace = drop;
}

quietReleaseLogs(__DEV__);
