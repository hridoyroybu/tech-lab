import { ALL_FEATURES } from '../../src/shared/data/features.data';
import { expect, test } from '../support/test';

test.describe('every online lab opens', () => {
  for (const { title, route } of ALL_FEATURES.filter(lab => lab.simulated)) {
    test(`${title} (${route})`, async ({ app }) => {
      await app.open(route);

      await expect(app.main).toContainText(/\w+(\s+\S+){20}/); // more than an empty page
      expect(app.errors).toEqual([]);
    });
  }
});
