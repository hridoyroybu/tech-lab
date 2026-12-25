/**
 * The one place that decides how the app runs.
 *
 *   hasBackend: true   → local, with the backend (Docker). Every page is on.
 *   hasBackend: false  → online, browser-only (GitHub Pages). Only pages
 *                        marked `simulated` in features.data.ts are shown;
 *                        login talks to Cognito directly.
 *
 * The switch is `hasBackend` in src/environments/environment*.ts. When the
 * line is missing it counts as true, so older environment files keep working.
 * Nothing else in the app reads that setting: ask this file instead.
 */
import { environment } from '../../environments/environment';
import { ALL_FEATURES, FEATURE_GROUPS, FeatureGroup, FeatureItem } from '../../shared/data/features.data';

const env: Record<string, unknown> = environment;

/** True when the backend runs next to the app (local Docker). */
export const HAS_BACKEND: boolean = env['hasBackend'] !== false;

/** Login code exchange and refresh go through the backend only when it exists. */
export const AUTH_VIA_BACKEND: boolean = HAS_BACKEND;

/** The feature a URL belongs to, by its first path segment ('/dataflow-hub/jobs' → '/dataflow-hub'). */
export function featureForUrl(url: string, features: FeatureItem[] = ALL_FEATURES): FeatureItem | undefined {
  const first = '/' + (url.split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? '');
  return features.find(f => f.route === first);
}

/**
 * Whether a page can be opened. Pages that are not in the feature list
 * (home, login callback, not-found) are always available.
 */
export function isPageAvailable(url: string, hasBackend = HAS_BACKEND): boolean {
  if (hasBackend) return true;
  const feature = featureForUrl(url);
  return !feature || feature.simulated;
}

/** Feature groups for the current mode; groups left empty are dropped. */
export function availableGroups(hasBackend = HAS_BACKEND, groups: FeatureGroup[] = FEATURE_GROUPS): FeatureGroup[] {
  if (hasBackend) return groups;
  return groups
    .map(g => ({ ...g, features: g.features.filter(f => f.simulated) }))
    .filter(g => g.features.length > 0);
}

/** Flat feature list for the current mode (used by search). */
export function availableFeatures(hasBackend = HAS_BACKEND): FeatureItem[] {
  return availableGroups(hasBackend).flatMap(g => g.features);
}

/** Whether a route is browser-only, from the single list in features.data.ts. */
export function isSimulatedRoute(route: string): boolean {
  return ALL_FEATURES.find(f => f.route === route)?.simulated ?? true;
}
