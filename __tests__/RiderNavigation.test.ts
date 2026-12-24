import { getMoreDestinations, MORE_GROUPS } from '../src/lib/riderNavigation';

describe('Rider secondary navigation', () => {
  it('provides one canonical More destination for every secondary module', () => {
    const destinations = getMoreDestinations();
    expect(destinations).toHaveLength(11);
    expect(new Set(destinations).size).toBe(destinations.length);
    expect(MORE_GROUPS).toHaveLength(4);
  });
});
