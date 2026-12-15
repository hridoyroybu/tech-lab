// UNIT — PostgresLabComponent logic with a fake API (no HTTP, no backend).
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { PostgresLabComponent } from './postgres-lab.component';
import { PostgresLabApi, WriteResponse } from './postgres-lab.api';
import { actionResponse, emptySummary, sampleDashboard, sampleSummary, writeResponse } from './testing/fixtures';

type FakeApi = { [K in keyof PostgresLabApi]: jest.Mock };

function fakeApi(): FakeApi {
  return {
    summary: jest.fn(() => of(sampleSummary())),
    dashboard: jest.fn(() => of(sampleDashboard())),
    loadSample: jest.fn(() => of(writeResponse('Sample data loaded.'))),
    clearAll: jest.fn(() => of(writeResponse('All data cleared.', emptySummary()))),
    saveWarehouse: jest.fn(() => of(writeResponse('Storage WH-KHL created.'))),
    deleteWarehouse: jest.fn(() => of(writeResponse('Storage deleted.'))),
    saveProduct: jest.fn(() => of(writeResponse('Product created.'))),
    deleteProduct: jest.fn(() => of(writeResponse('Product deleted.'))),
    saveCustomer: jest.fn(() => of(writeResponse('Customer C-103 created.'))),
    deleteCustomer: jest.fn(() => of(writeResponse('Customer deleted.'))),
    moveStock: jest.fn(() => of(writeResponse('SKU-LAP-14 at WH-DHK: 8 -> 10 on hand.'))),
    saveOrder: jest.fn(() => of(writeResponse('Order ORD-9005 created with 1 line(s).'))),
    deleteOrder: jest.fn(() => of(writeResponse('Order deleted.'))),
    orderAction: jest.fn(() => of(actionResponse('ORD-9001', 'allocated'))),
  } as unknown as FakeApi;
}

function httpError(status: number, error: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error });
}

describe('PostgresLabComponent', () => {
  let fixture: ComponentFixture<PostgresLabComponent>;
  let c: PostgresLabComponent;
  let api: FakeApi;
  let confirmSpy: jest.SpyInstance;

  beforeEach(async () => {
    api = fakeApi();
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    await TestBed.configureTestingModule({
      imports: [PostgresLabComponent],
      providers: [{ provide: PostgresLabApi, useValue: api }],
    }).compileComponents();
    fixture = TestBed.createComponent(PostgresLabComponent);
    c = fixture.componentInstance;
    fixture.detectChanges(); // ngOnInit → summary()
  });

  afterEach(() => jest.restoreAllMocks());

  describe('loading', () => {
    it('loads the summary on start and pre-fills the selects', () => {
      expect(api.summary).toHaveBeenCalledTimes(1);
      expect(c.loading).toBe(false);
      expect(c.summary?.orders.length).toBe(4);
      expect(c.stockForm.warehouseId).toBe('WH-DHK');
      expect(c.stockForm.sku).toBe('SKU-DCK-USB');
      expect(c.orderForm.customerId).toBe('C-101');
    });

    it('shows the backend message when loading fails', () => {
      api.summary.mockReturnValue(throwError(() => httpError(500, { error: 'Database is down' })));
      c.ngOnInit();
      expect(c.loading).toBe(false);
      expect(c.notice).toEqual({ kind: 'error', text: 'Database is down' });
    });

    it('says the backend is not reachable on a network error (status 0)', () => {
      api.summary.mockReturnValue(throwError(() => httpError(0, null)));
      c.ngOnInit();
      expect(c.notice).toEqual({ kind: 'error', text: 'Backend is not reachable.' });
    });
  });

  describe('writes', () => {
    it('a successful write shows the message, replaces the summary and bumps the dashboard version', () => {
      const v = c.dataVersion;
      c.clearAll();
      expect(api.clearAll).toHaveBeenCalled();
      expect(c.notice).toEqual({ kind: 'ok', text: 'All data cleared.' });
      expect(c.summary?.orders).toEqual([]);
      expect(c.dataVersion).toBe(v + 1);
      expect(c.busy).toBe(false);
    });

    it('nothing happens when the user cancels the confirm dialog', () => {
      confirmSpy.mockReturnValue(false);
      c.loadSample();
      c.clearAll();
      c.deleteWarehouse(sampleSummary().warehouses[0]);
      expect(api.loadSample).not.toHaveBeenCalled();
      expect(api.clearAll).not.toHaveBeenCalled();
      expect(api.deleteWarehouse).not.toHaveBeenCalled();
    });

    it('is busy while a request is in flight (buttons disabled), then not', () => {
      const pending = new Subject<WriteResponse>();
      api.loadSample.mockReturnValue(pending);
      c.loadSample();
      expect(c.busy).toBe(true);
      pending.next(writeResponse('Sample data loaded.'));
      pending.complete();
      expect(c.busy).toBe(false);
    });

    it('a 409 from the backend is shown as an error notice and the form keeps its values', () => {
      api.saveWarehouse.mockReturnValue(throwError(() => httpError(409, { error: 'Already exists.' })));
      c.warehouseForm = { warehouseId: 'WH-DHK', name: 'Dup', region: 'x', capacityUnits: 10, pickPriority: 1 };
      c.saveWarehouse();
      expect(c.notice).toEqual({ kind: 'error', text: 'Already exists.' });
      expect(c.warehouseForm.name).toBe('Dup');
      expect(c.busy).toBe(false);
    });

    it('dismissNotice clears the notice', () => {
      c.clearAll();
      c.dismissNotice();
      expect(c.notice).toBeNull();
    });
  });

  describe('admin forms', () => {
    it('edit → save sends a PUT flag, then resets the form', () => {
      const w = sampleSummary().warehouses[0];
      c.editWarehouse(w);
      expect(c.editingWarehouse).toBe('WH-DHK');
      expect(c.warehouseForm.name).toBe('Dhaka Central DC');
      c.saveWarehouse();
      expect(api.saveWarehouse).toHaveBeenCalledWith(expect.objectContaining({ warehouseId: 'WH-DHK' }), true);
      expect(c.editingWarehouse).toBeNull();
      expect(c.warehouseForm.warehouseId).toBe('');
    });

    it('customer edit passes the id; a new customer passes null', () => {
      c.saveCustomer();
      expect(api.saveCustomer).toHaveBeenLastCalledWith(expect.anything(), null);
      c.editCustomer(sampleSummary().customers[0]);
      c.saveCustomer();
      expect(api.saveCustomer).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'supply@aster.example' }), 'C-101');
    });

    it('stock move resets quantity and note after success', () => {
      // Copy the body at call time: the component resets the same form object afterwards
      // (HttpClient serialises the body when it sends, so real requests are unaffected).
      let sent: unknown;
      api.moveStock.mockImplementation((input: object) => {
        sent = { ...input };
        return of(writeResponse('ok'));
      });
      c.stockForm = { warehouseId: 'WH-DHK', sku: 'SKU-LAP-14', mode: 'receive', quantity: 7, note: 'PO-9' };
      c.moveStock();
      expect(sent).toEqual(expect.objectContaining({ quantity: 7, note: 'PO-9' }));
      expect(c.stockForm.quantity).toBe(1);
      expect(c.stockForm.note).toBe('');
    });

    it('usedPct caps at 100', () => {
      expect(c.usedPct({ ...sampleSummary().warehouses[0], usedUnits: 50, capacityUnits: 200 })).toBe(25);
      expect(c.usedPct({ ...sampleSummary().warehouses[0], usedUnits: 900, capacityUnits: 100 })).toBe(100);
    });
  });

  describe('order form', () => {
    it('draft total uses current prices and ignores empty lines', () => {
      c.orderLines = [{ sku: 'SKU-LAP-14', quantity: 2 }, { sku: 'SKU-DCK-USB', quantity: 3 }, { sku: '', quantity: 5 }];
      expect(c.draftTotal).toBe(2 * 980 + 3 * 145);
    });

    it('removing the last line leaves one empty line', () => {
      c.orderLines = [{ sku: 'SKU-LAP-14', quantity: 1 }];
      c.removeLine(0);
      expect(c.orderLines).toEqual([{ sku: '', quantity: 1 }]);
      c.addLine();
      expect(c.orderLines.length).toBe(2);
    });

    it('save drops empty lines and sends numbers', () => {
      c.orderLines = [{ sku: 'SKU-LAP-14', quantity: '2' as unknown as number }, { sku: '', quantity: 1 }];
      c.saveOrder();
      expect(api.saveOrder).toHaveBeenCalledWith(
        expect.objectContaining({ lines: [{ sku: 'SKU-LAP-14', quantity: 2 }] }), null);
      expect(c.orderLines).toEqual([{ sku: '', quantity: 1 }]);
    });

    it('editing an order copies its lines; cancel keeps the chosen customer', () => {
      const o = sampleSummary().orders[0];
      c.editOrder(o);
      expect(c.editingOrder).toBe('ORD-9001');
      expect(c.orderLines.map(l => l.sku)).toEqual(['SKU-LAP-14', 'SKU-DCK-USB', 'SKU-MON-27']);
      c.cancelOrderEdit();
      expect(c.editingOrder).toBeNull();
      expect(c.orderForm.customerId).toBe('C-100');
    });

    it('availableFor sums available stock across storages', () => {
      expect(c.availableFor('SKU-LAP-14')).toBe(11);
      expect(c.availableFor('SKU-NONE')).toBe(0);
    });
  });

  describe('orders list and actions', () => {
    it('filters by status and counts per status', () => {
      expect(c.visibleOrders.length).toBe(4);
      c.statusFilter = 'backordered';
      expect(c.visibleOrders.map(o => o.orderId)).toEqual(['ORD-9004']);
      expect(c.statusCount('pending')).toBe(1);
      expect(c.statusCount('cancelled')).toBe(0);
    });

    it('can(): which buttons each status allows', () => {
      const o = (status: string) => ({ ...sampleSummary().orders[0], status }) as never;
      const allowed = (status: string) =>
        (['allocate', 'release', 'ship', 'cancel', 'edit', 'delete'] as const).filter(a => c.can(o(status), a));
      expect(allowed('pending')).toEqual(['allocate', 'cancel', 'edit', 'delete']);
      expect(allowed('backordered')).toEqual(['allocate', 'release', 'cancel', 'edit', 'delete']);
      expect(allowed('allocated')).toEqual(['release', 'ship', 'cancel']);
      expect(allowed('shipped')).toEqual([]);
      expect(allowed('cancelled')).toEqual(['delete']);
    });

    it('an action stores the transaction log and refreshes the summary', () => {
      const o = sampleSummary().orders[0];
      c.act(o, 'allocate');
      expect(api.orderAction).toHaveBeenCalledWith('ORD-9001', 'allocate');
      expect(c.lastTx?.status).toBe('allocated');
      expect(c.actionOrderId).toBeNull();
    });

    it('cancel asks first; declining sends nothing', () => {
      confirmSpy.mockReturnValue(false);
      c.act(sampleSummary().orders[0], 'cancel');
      expect(api.orderAction).not.toHaveBeenCalled();
    });

    it('an action error is shown and the row is no longer marked busy', () => {
      api.orderAction.mockReturnValue(throwError(() => httpError(404, { error: 'Order ORD-9001 does not exist.' })));
      c.act(sampleSummary().orders[0], 'ship');
      expect(c.notice).toEqual({ kind: 'error', text: 'Order ORD-9001 does not exist.' });
      expect(c.actionOrderId).toBeNull();
    });
  });

  describe('formatting', () => {
    it('money and signed numbers', () => {
      expect(c.money(1250)).toBe('$1,250.00');
      expect(c.signed(5)).toBe('+5');
      expect(c.signed(-2)).toBe('-2');
      expect(c.signed(0)).toBe('0');
    });

    it('sqlText follows the selected snippet', () => {
      c.activeSql = 'allocation';
      expect(c.sqlText()).toBe('BEGIN; ... COMMIT;');
    });
  });
});
