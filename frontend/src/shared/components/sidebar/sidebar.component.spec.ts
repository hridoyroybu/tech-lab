import { AuthService } from '../../../core/auth/auth.service';
import { ALL_FEATURES } from '../../data/features.data';
import { SidebarComponent } from './sidebar.component';

describe('SidebarComponent labels', () => {
  const sidebar = new SidebarComponent({ getUser: () => null } as unknown as AuthService);
  const items = sidebar.groups.flatMap(g => g.items);

  it('links exactly the pages in features.data.ts', () => {
    expect(items.map(i => i.route).sort()).toEqual(ALL_FEATURES.map(f => f.route).sort());
  });

  it('takes every real/simulated label from features.data.ts', () => {
    for (const item of items) {
      expect({ route: item.route, simulated: item.simulated })
        .toEqual({ route: item.route, simulated: ALL_FEATURES.find(f => f.route === item.route)!.simulated });
    }
  });
});
