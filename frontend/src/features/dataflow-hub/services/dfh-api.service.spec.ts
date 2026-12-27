import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DfhApiService } from './dfh-api.service';

describe('DfhApiService', () => {
  let api: DfhApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(DfhApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const next = (path: string) => http.expectOne(r => r.url.endsWith(`/prod${path}`));

  it('sends the file with its settings, and a new key for every upload', () => {
    const upload = () => {
      void api.uploadJob(new File(['id\n1'], 'a.csv'), 'dedup', '{}');
      return next('/jobs/upload').request;
    };
    const [first, second] = [upload(), upload()];

    expect((first.body.get('file') as File).name).toBe('a.csv');
    expect(first.body.get('processingType')).toBe('dedup');
    expect(first.headers.get('Idempotency-Key')).not.toBe(second.headers.get('Idempotency-Key'));
  });

  it('knows whether a job is gone or still stopping', async () => {
    const deleteWith = (status: number) => {
      const done = api.deleteJob('j-1');
      next('/jobs/j-1').flush(null, { status, statusText: 'OK' });
      return done;
    };
    expect(await deleteWith(204)).toBe('deleted');
    expect(await deleteWith(202)).toBe('cancelling');
  });

  it('saves a result under the name the server gives, also in other languages', async () => {
    const names: string[] = [];
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined });
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });

    for (const header of [`attachment; filename="a.csv"; filename*=UTF-8''${encodeURIComponent('গ্রাহক.csv')}`, 'attachment; filename="b.csv"', '']) {
      const done = api.downloadResult('j-1', 'clean', 'fallback.csv');
      next('/jobs/j-1/download/clean').flush(new Blob(['x']), { headers: header ? { 'content-disposition': header } : {} });
      await done;
    }

    expect(names).toEqual(['গ্রাহক.csv', 'b.csv', 'fallback.csv']);
    click.mockRestore();
  });
});
