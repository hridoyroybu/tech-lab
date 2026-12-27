import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => { document.cookie = 'tech_lab_theme=; Max-Age=0; Path=/'; });

  it('starts light', () => {
    expect(new ThemeService().theme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('switches the page, and remembers the choice for the next visit', () => {
    new ThemeService().toggleTheme();
    expect(document.documentElement.dataset['theme']).toBe('dark');

    const nextVisit = new ThemeService();
    expect(nextVisit.theme()).toBe('dark');
    nextVisit.toggleTheme();
    expect(new ThemeService().theme()).toBe('light');
  });
});
