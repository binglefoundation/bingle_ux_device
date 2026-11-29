// React Native 0.87 sends console output to the iOS system log in release
// builds, marked public, so anything logged can be read from a connected
// computer or a sysdiagnose. Drop everything below a warning there.
// index.js imports this before anything else.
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
