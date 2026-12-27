import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { NavComponent } from './nav.component';

describe('NavComponent', () => {
  let nav: NavComponent;
  let expiresAt: number | null;
  const opened = jest.fn();

  beforeEach(() => {
    opened.mockReset();
    expiresAt = null;
    const auth = { getUser: () => null, getSavedUserInfo: () => ({ email: 'ada@example.com' }), getExpiresAt: () => expiresAt };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }] });
    jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockImplementation(opened);
    nav = TestBed.createComponent(NavComponent).componentInstance;
  });

  const search = (text: string) => { nav.searchQuery = text; nav.onSearchInput(); return nav.searchResults; };
  const press = (key: string) => nav.onSearchKeydown(new KeyboardEvent('keydown', { key }));

  describe('search', () => {
    it('finds a lab by its title and marks the matching letters', () => {
      const [first] = search('hash');
      expect(first.route).toBe('/hashing');
      expect(first.highlightedTitle).toMatch(/<mark>hash<\/mark>/i);
    });

    it('finds a lab by its tag, and shows which tag', () => {
      const found = search('tcp').find(r => r.route === '/internet');
      expect(found?.matchedTag).toBe('TCP');
    });

    it('shows seven results at most, and none for an empty search', () => {
      expect(search('e')).toHaveLength(7);
      expect(search('  ')).toEqual([]);
      expect(nav.searchOpen).toBe(false);
    });

    it('works with the keyboard', () => {
      const results = search('e');
      ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Enter'].forEach(press);
      expect(opened).toHaveBeenCalledWith(results[1].route);
      expect(nav.searchOpen).toBe(false);
    });

    it('Enter opens the first result when none is chosen', () => {
      const [first] = search('hash');
      press('Enter');
      expect(opened).toHaveBeenCalledWith(first.route);
    });
  });

  describe('profile menu', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('shows the first letters of the email', () => expect(nav.initials).toBe('AE'));

    it('counts down the time left, only while it is open', () => {
      expiresAt = Date.now() + 65_000;
      nav.toggleProfile();
      expect(nav.sessionRemainingTime).toBe('1:05');
      jest.advanceTimersByTime(6_000);
      expect(nav.sessionRemainingTime).toBe('0:59');

      nav.closeProfile();
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});
