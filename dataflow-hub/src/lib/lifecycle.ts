/**
 * Process lifecycle flag shared by the HTTP server and the health route.
 * Once shutdown starts, /health returns 503 so Docker/load balancers stop
 * routing new traffic while in-flight requests finish.
 */
let shuttingDown = false;

export function markShuttingDown(): void {
  shuttingDown = true;
}

export function isShuttingDown(): boolean {
  return shuttingDown;
}
