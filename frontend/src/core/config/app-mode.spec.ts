import { ALL_FEATURES } from '../../shared/data/features.data';
import { availableFeatures, availableGroups, featureForUrl, isPageAvailable, isSimulatedRoute } from './app-mode';

describe('app-mode', () => {
  it('finds the page a URL belongs to, ignoring sub-paths and query', () => {
    expect(featureForUrl('/dataflow-hub/jobs?page=2')?.route).toBe('/dataflow-hub');
    expect(featureForUrl('/hashing#top')?.route).toBe('/hashing');
    expect(featureForUrl('/')).toBeUndefined();
  });

  it('with a backend, every page is available', () => {
    expect(isPageAvailable('/dataflow-hub', true)).toBe(true);
    expect(availableFeatures(true)).toHaveLength(ALL_FEATURES.length);
  });

  it('without a backend, only simulated pages are available', () => {
    expect(isPageAvailable('/dataflow-hub/jobs', false)).toBe(false);
    expect(isPageAvailable('/websockets', false)).toBe(false);
    expect(isPageAvailable('/hashing', false)).toBe(true);
    expect(isPageAvailable('/jwt', false)).toBe(true);
    // Pages outside the feature list (home, login callback, 404) stay open.
    expect(isPageAvailable('/', false)).toBe(true);
    expect(isPageAvailable('/callback?code=x', false)).toBe(true);
    expect(isPageAvailable('/local-only?page=/s3', false)).toBe(true);
  });

  it('without a backend, lists hold only simulated pages and drop empty groups', () => {
    const groups = availableGroups(false);
    expect(groups.every(g => g.features.length > 0)).toBe(true);
    expect(groups.flatMap(g => g.features).every(f => f.simulated)).toBe(true);
    expect(availableFeatures(false).map(f => f.route)).not.toContain('/dataflow-hub');
  });

  it('labels: 19 browser-only pages, 23 that need the backend', () => {
    expect(ALL_FEATURES.filter(f => f.simulated)).toHaveLength(19);
    expect(ALL_FEATURES.filter(f => !f.simulated)).toHaveLength(23);
    expect(isSimulatedRoute('/jwt')).toBe(true);
    expect(isSimulatedRoute('/sse')).toBe(false);
  });
});
