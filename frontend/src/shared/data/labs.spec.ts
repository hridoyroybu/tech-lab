import { Route } from '@angular/router';
import { routes } from '../../app.routes';
import { ALL_FEATURES } from './features.data';
import { PLAIN_INTROS } from './plain-intros.data';

const flatten = (list: Route[]): Route[] => list.flatMap(r => [r, ...flatten(r.children ?? [])]);

describe('The list of labs', () => {
  it('every lab has a page, and every address is used once', () => {
    const paths = flatten(routes).map(r => `/${r.path}`);
    const labs = ALL_FEATURES.map(f => f.route);
    expect(labs.filter(route => !paths.includes(route))).toEqual([]);
    expect(new Set(labs).size).toBe(labs.length);
  });

  it('every lab can be found: it has a title, a description and tags', () => {
    const incomplete = ALL_FEATURES.filter(f => !f.title || f.description.length < 20 || !f.tags.length || !f.icon);
    expect(incomplete.map(f => f.route)).toEqual([]);
  });

  it('every simple explanation is complete', () => {
    for (const [lab, intro] of Object.entries(PLAIN_INTROS)) {
      const complete = !!intro.simple && !!intro.problem && intro.terms.every(t => t.term && t.meaning);
      expect({ lab, complete }).toEqual({ lab, complete: true });
    }
  });
});
