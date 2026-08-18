import{a as C}from"./chunk-5ZUZOPLA.js";import{Ha as w,Ia as h,O as r,aa as x,ba as s,ca as d,ea as m,ga as p,l as f,la as e,ma as n,na as i,pa as g,qa as v,ya as t}from"./chunk-MBLZB6XS.js";import"./chunk-EH2LGOXC.js";import"./chunk-YDOPGCYI.js";import"./chunk-LV7Y7JYD.js";var S=()=>["Architecture","Design Patterns"];function y(o,u){if(o&1&&(e(0,"div",8)(1,"div",20)(2,"div",21)(3,"span",22),t(4,"MVVM"),n(),e(5,"span",23),t(6,"Used in \u2192 Angular frontend"),n()(),e(7,"p",24),t(8," The "),e(9,"strong"),t(10,"ViewModel"),n(),t(11," holds all state and logic. The "),e(12,"strong"),t(13,"View"),n(),t(14," declares bindings to that state \u2014 no manual DOM calls. When ViewModel state changes, Angular's change detection updates the View automatically. The "),e(15,"strong"),t(16,"Model"),n(),t(17," (services, HTTP) knows nothing about the UI. "),n(),e(18,"div",25)(19,"span",26),t(20,"Key principle"),n(),t(21," The ViewModel never references the View. The View reacts to ViewModel state via data binding \u2014 interpolation, property binding, and event binding. "),n()(),e(22,"div",27)(23,"div",28)(24,"div",29),t(25,"User action"),i(26,"br"),e(27,"small"),t(28,"(click, input)"),n()(),e(29,"div",30),t(30,"\u2192"),n(),e(31,"div",31),t(32,"ViewModel"),i(33,"br"),e(34,"small"),t(35,"component .ts"),n()(),e(36,"div",30),t(37,"\u2192"),n(),e(38,"div",32),t(39,"Model"),i(40,"br"),e(41,"small"),t(42,"services / HTTP"),n()()(),e(43,"div",33)(44,"div",34),t(45,"state update triggers data binding"),n(),e(46,"div",35),t(47,"\u2191 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190"),n()(),e(48,"div",36)(49,"div",37),t(50,"View"),i(51,"br"),e(52,"small"),t(53,"component .html"),n()(),e(54,"div",38),t(55,"\u21CB data binding"),n(),e(56,"div",31),t(57,"ViewModel"),n()()(),e(58,"div",39)(59,"div",40)(60,"div",41)(61,"div",42)(62,"span",43),t(63,"ViewModel"),n(),e(64,"span",44),t(65,"frontend/src/features/storage/storage.component.ts"),n()(),e(66,"p",45),t(67,"Owns all state and business logic. The View binds to its properties."),n()(),e(68,"pre",46),i(69,"code",47),n()(),e(70,"div",48),t(71,"\u2195 data binding (Angular change detection)"),n(),e(72,"div",49)(73,"div",41)(74,"div",42)(75,"span",50),t(76,"View"),n(),e(77,"span",44),t(78,"frontend/src/features/storage/storage.component.html"),n()(),e(79,"p",45),t(80,"Declares bindings. Contains zero logic \u2014 all conditionals and loops are structural, not imperative."),n()(),e(81,"pre",46),i(82,"code",47),n()(),e(83,"div",48),t(84,"\u2195 method calls / Observables"),n(),e(85,"div",51)(86,"div",41)(87,"div",42)(88,"span",52),t(89,"Model"),n(),e(90,"span",44),t(91,"frontend/src/core/auth/auth.service.ts"),n()(),e(92,"p",45),t(93,"Pure data and business logic. No HTML, no DOM, no component knowledge."),n()(),e(94,"pre",46),i(95,"code",47),n()()()()),o&2){let a=v();r(69),d("textContent",a.mvvmViewModelCode),r(13),d("textContent",a.mvvmViewCode),r(13),d("textContent",a.mvvmModelCode)}}function P(o,u){if(o&1&&(e(0,"div",8)(1,"div",20)(2,"div",21)(3,"span",53),t(4,"MVC"),n(),e(5,"span",23),t(6,"Used in \u2192 Express backend"),n()(),e(7,"p",24),t(8," The "),e(9,"strong"),t(10,"Controller"),n(),t(11," receives an HTTP request, extracts input, and calls the "),e(12,"strong"),t(13,"Model"),n(),t(14," to perform business logic or data access. The Model returns data to the Controller, which formats the "),e(15,"strong"),t(16,"View"),n(),t(17," \u2014 in a REST API, the View is the JSON response body. "),n(),e(18,"div",25)(19,"span",26),t(20,"Key principle"),n(),t(21," The Controller coordinates \u2014 it does not contain business logic or data access. Those live in the Model. The View (JSON) is just the output format. "),n()(),e(22,"div",27)(23,"div",28)(24,"div",29),t(25,"HTTP Request"),i(26,"br"),e(27,"small"),t(28,"POST /api/redis/set"),n()(),e(29,"div",30),t(30,"\u2192"),n(),e(31,"div",54),t(32,"Controller"),i(33,"br"),e(34,"small"),t(35,"redis.routes.ts"),n()(),e(36,"div",30),t(37,"\u2192"),n(),e(38,"div",32),t(39,"Model"),i(40,"br"),e(41,"small"),t(42,"lib/redis.ts"),n()()(),e(43,"div",33)(44,"div",34),t(45,"data returned to Controller"),n(),e(46,"div",35),t(47,"\u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190"),n()(),e(48,"div",36)(49,"div",37),t(50,"View"),i(51,"br"),e(52,"small"),t(53,"JSON response"),n()(),e(54,"div",30),t(55,"\u2190"),n(),e(56,"div",54),t(57,"Controller"),i(58,"br"),e(59,"small"),t(60,"res.json(...)"),n()()()(),e(61,"div",39)(62,"div",55)(63,"div",41)(64,"div",42)(65,"span",56),t(66,"Controller"),n(),e(67,"span",44),t(68,"backend/src/routes/redis.routes.ts"),n()(),e(69,"p",45),t(70,"Receives the request, validates input, delegates to the Model, and sends the View (JSON)."),n()(),e(71,"pre",46),i(72,"code",47),n()(),e(73,"div",48),t(74,"\u2195 function call"),n(),e(75,"div",51)(76,"div",41)(77,"div",42)(78,"span",52),t(79,"Model"),n(),e(80,"span",44),t(81,"backend/src/lib/redis.ts"),n()(),e(82,"p",45),t(83,"Pure data access. No HTTP knowledge \u2014 can be called from any route, test, or background job."),n()(),e(84,"pre",46),i(85,"code",47),n()(),e(86,"div",48),t(87,"\u2195 return data \u2192 Controller \u2192 format as JSON"),n(),e(88,"div",49)(89,"div",41)(90,"div",42)(91,"span",50),t(92,"View"),n(),e(93,"span",44),t(94,"HTTP Response body"),n()(),e(95,"p",45),t(96,'In a REST API the "View" is the JSON payload. It is built by the Controller from Model data.'),n()(),e(97,"pre",46),i(98,"code",47),n()()()()),o&2){let a=v();r(72),d("textContent",a.mvcControllerCode),r(13),d("textContent",a.mvcModelCode),r(13),d("textContent",a.mvcViewCode)}}function E(o,u){if(o&1&&(e(0,"div",8)(1,"div",20)(2,"div",21)(3,"span",57),t(4,"MVP"),n(),e(5,"span",23),t(6,"Conceptual \u2014 not used in this codebase"),n()(),e(7,"p",24),t(8," The "),e(9,"strong"),t(10,"Presenter"),n(),t(11," holds a direct reference to a "),e(12,"strong"),t(13,"View interface"),n(),t(14," and calls it imperatively: "),e(15,"code"),t(16,"view.renderEntries(data)"),n(),t(17,". The View is passive \u2014 it does nothing on its own. This makes the Presenter fully testable (inject a mock View), but requires defining an explicit interface for every UI action. "),n(),e(18,"div",25)(19,"span",26),t(20,"Key principle"),n(),t(21," The Presenter drives the View by calling its methods. Unlike MVVM, there is no data binding \u2014 the Presenter must explicitly tell the View what to display after every state change. "),n(),e(22,"div",58)(23,"span"),t(24,"\uF4A1"),n(),t(25," This codebase uses MVVM (Angular) for the frontend and MVC (Express) for the backend. MVP is shown here as a contrast \u2014 it was common in Android pre-Jetpack and WinForms. "),n()(),e(26,"div",27)(27,"div",28)(28,"div",29),t(29,"User action"),i(30,"br"),e(31,"small"),t(32,"(click Add)"),n()(),e(33,"div",30),t(34,"\u2192"),n(),e(35,"div",37),t(36,"View"),i(37,"br"),e(38,"small"),t(39,"calls presenter"),n()(),e(40,"div",30),t(41,"\u2192"),n(),e(42,"div",59),t(43,"Presenter"),i(44,"br"),e(45,"small"),t(46,"StoragePresenter"),n()(),e(47,"div",30),t(48,"\u2192"),n(),e(49,"div",32),t(50,"Model"),i(51,"br"),e(52,"small"),t(53,"localStorage"),n()()(),e(54,"div",33)(55,"div",34),t(56,"Presenter calls view.renderEntries() directly"),n(),e(57,"div",35),t(58,"\u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190 \u2190"),n()()(),e(59,"div",39)(60,"div",49)(61,"div",41)(62,"div",42)(63,"span",50),t(64,"View"),n(),e(65,"span",60),t(66,"Hypothetical \u2014 IStorageView.ts"),n()(),e(67,"p",45),t(68,"A passive interface. The View only renders what the Presenter tells it to \u2014 it has no logic."),n()(),e(69,"pre",46),i(70,"code",47),n()(),e(71,"div",48),t(72,"\u2195 Presenter calls view.xxx() methods"),n(),e(73,"div",61)(74,"div",41)(75,"div",42)(76,"span",62),t(77,"Presenter"),n(),e(78,"span",60),t(79,"Hypothetical \u2014 StoragePresenter.ts"),n()(),e(80,"p",45),t(81,"Contains all logic. Holds the View reference and calls its methods after every state change."),n()(),e(82,"pre",46),i(83,"code",47),n()(),e(84,"div",48),t(85,"\u2195 reads/writes data"),n(),e(86,"div",51)(87,"div",41)(88,"div",42)(89,"span",52),t(90,"Model"),n(),e(91,"span",44),t(92,"localStorage / fetch / any data source"),n()(),e(93,"p",45),t(94,"Same as in MVC and MVVM \u2014 pure data and business logic with no UI awareness."),n()(),e(95,"pre",46),i(96,"code",47),n()()()()),o&2){let a=v();r(70),d("textContent",a.mvpViewCode),r(13),d("textContent",a.mvpPresenterCode),r(13),d("textContent",a.mvpModelCode)}}var M=(()=>{class o{constructor(){this.activeTab="mvvm",this.mvvmViewModelCode=`
// frontend/src/features/storage/storage.component.ts

export class StorageComponent {
  // \u2193 View binds to these \u2014 no manual DOM updates needed
  entries: StorageEntry[] = [];
  activeTab: StorageTab = 'local';
  newKey = '';
  newVal = '';

  add(): void {
    localStorage.setItem(this.newKey, this.newVal);
    this.loadEntries(); // mutate state \u2192 View auto-refreshes
  }

  loadEntries(): void {
    // ViewModel never touches the DOM directly
    this.entries = Object.keys(localStorage).map(k => ({
      key: k, val: localStorage.getItem(k) ?? ''
    }));
  }
}`.trim(),this.mvvmViewCode=`
<!-- frontend/src/features/storage/storage.component.html -->

<!-- Two-way binding: keeps input in sync with ViewModel property -->
<input [(ngModel)]="newKey" placeholder="key" />
<input [(ngModel)]="newVal" placeholder="value" />
<button (click)="add()">Add</button>

<!-- One-way binding: ViewModel.entries \u2192 rendered list -->
@for (e of entries; track e.key) {
  <div class="entry-row">
    <span>{{ e.key }}</span>   <!-- auto-updates when entries changes -->
    <span>{{ e.val }}</span>
  </div>
}`.trim(),this.mvvmModelCode=`
// frontend/src/core/auth/auth.service.ts

export class AuthService {
  private accessToken: string | null = null;
  private idToken:     string | null = null;

  isAuthenticated(): boolean {
    return !!this.accessToken;
  }

  getUser(): JwtPayload | null {
    if (!this.idToken) return null;
    return this.decodeToken(this.idToken);
  }
  // \u2191 Pure logic \u2014 works the same in a unit test, a CLI, or any UI
}`.trim(),this.mvcControllerCode=`
// backend/src/routes/redis.routes.ts

// Controller \u2014 orchestrates, does not store data or contain logic
router.post('/set', async (req, res) => {
  const { key, value, ttl } = req.body; // \u2460 extract input

  if (!key || !value) {
    res.status(400).json({ error: 'key and value required' });
    return;
  }

  const client = getRedisClient(); // \u2461 call Model
  if (ttl) await client.set(key, value, 'EX', ttl);
  else     await client.set(key, value);

  res.json({ success: true, key }); // \u2462 return View
});`.trim(),this.mvcModelCode=`
// backend/src/lib/redis.ts

// Model \u2014 data layer, zero knowledge of HTTP or the response format
let _client: Redis | null = null;

export function getRedisClient(): Redis {
  if (!_client)
    _client = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
  return _client;
  // \u2191 Returns the connection; the Controller decides what to do with it
}`.trim(),this.mvcViewCode=`
// The View \u2014 serialised JSON sent to the client
{
  "success": true,
  "key":     "username"
}

// In a traditional web MVC (Rails, Django) the View would be an HTML template.
// In a REST API the View is the JSON contract \u2014 same separation, different format.`.trim(),this.mvpViewCode=`
// Hypothetical \u2014 IStorageView.ts

// The View is defined as an interface \u2014 making it mockable in tests
interface IStorageView {
  renderEntries(entries: StorageEntry[]): void;
  showError(message: string): void;
  clearForm(): void;
}

// The concrete View (e.g. a DOM component) implements it:
class StorageDomView implements IStorageView {
  renderEntries(entries: StorageEntry[]): void {
    // manually build DOM \u2014 no data binding
    this.listEl.innerHTML = entries
      .map(e => \`<div>\${e.key}: \${e.val}</div>\`)
      .join('');
  }
  showError(msg: string): void { this.errorEl.textContent = msg; }
  clearForm(): void  { this.keyInput.value = this.valInput.value = ''; }
}`.trim(),this.mvpPresenterCode=`
// Hypothetical \u2014 StoragePresenter.ts

class StoragePresenter {
  // \u2193 Direct reference to the View \u2014 the defining trait of MVP
  constructor(private view: IStorageView) {}

  add(key: string, value: string): void {
    if (!key || !value) {
      this.view.showError('Key and value are required'); // \u2190 imperative
      return;
    }
    localStorage.setItem(key, value);           // call Model
    this.view.renderEntries(this.loadAll());    // \u2190 imperatively update View
    this.view.clearForm();                      // \u2190 tell View to reset
  }

  // Easy to unit-test: inject a mock IStorageView
  // const p = new StoragePresenter(mockView);
  // p.add('key', 'val');
  // expect(mockView.renderEntries).toHaveBeenCalled();
}`.trim(),this.mvpModelCode=`
// Model is identical across all three patterns.
// The only difference is who calls it and who updates the UI.

// MVC  \u2192 Controller calls Model, then formats View (JSON / HTML)
// MVP  \u2192 Presenter calls Model, then calls view.render() directly
// MVVM \u2192 ViewModel calls Model, then mutates state; View binds automatically`.trim()}setTab(a){this.activeTab=a}static{this.\u0275fac=function(c){return new(c||o)}}static{this.\u0275cmp=f({type:o,selectors:[["app-patterns"]],standalone:!0,features:[w],decls:106,vars:14,consts:[[1,"patterns-page"],["title","\u{1F3DB} Design Patterns",3,"breadcrumbs"],["role","tablist","aria-label","Design patterns",1,"tabs-bar"],["role","tab",1,"tab-btn","tab-mvvm",3,"click"],[1,"tab-acronym"],[1,"tab-sub"],["role","tab",1,"tab-btn","tab-mvc",3,"click"],["role","tab",1,"tab-btn","tab-mvp",3,"click"],["role","tabpanel",1,"pattern-content"],[1,"compare-section"],[1,"compare-title"],[1,"compare-wrap"],[1,"compare-table"],[1,"badge-mvc","col-head"],[1,"badge-mvp","col-head"],[1,"badge-mvvm","col-head"],[1,"row-label"],[1,"cell-partial"],[1,"cell-yes"],[1,"cell-no"],[1,"overview-card"],[1,"overview-header"],[1,"pattern-badge","badge-mvvm"],[1,"used-in"],[1,"overview-desc"],[1,"key-principle"],[1,"kp-label"],[1,"flow-wrap"],[1,"flow-row"],[1,"flow-node"],[1,"flow-arrow"],[1,"flow-node","flow-node--vm"],[1,"flow-node","flow-node--model"],[1,"flow-return"],[1,"flow-return-label"],[1,"flow-return-arrow"],[1,"flow-view-row"],[1,"flow-node","flow-node--view"],[1,"flow-binding"],[1,"layers"],[1,"layer-card","layer-vm"],[1,"layer-header"],[1,"layer-title-row"],[1,"layer-badge","badge-vm"],[1,"layer-file"],[1,"layer-role"],[1,"code-block"],[3,"textContent"],[1,"layer-connector"],[1,"layer-card","layer-view"],[1,"layer-badge","badge-view"],[1,"layer-card","layer-model"],[1,"layer-badge","badge-model"],[1,"pattern-badge","badge-mvc"],[1,"flow-node","flow-node--ctrl"],[1,"layer-card","layer-ctrl"],[1,"layer-badge","badge-ctrl"],[1,"pattern-badge","badge-mvp"],[1,"conceptual-note"],[1,"flow-node","flow-node--pres"],[1,"layer-file","hypothetical"],[1,"layer-card","layer-pres"],[1,"layer-badge","badge-pres"]],template:function(c,l){c&1&&(e(0,"div",0)(1,"app-page-header",1)(2,"p"),t(3,"MVC, MVP, and MVVM \u2014 explained using the actual files in this codebase, not a textbook example."),n()(),e(4,"div",2)(5,"button",3),g("click",function(){return l.setTab("mvvm")}),e(6,"span",4),t(7,"MVVM"),n(),e(8,"span",5),t(9,"Angular frontend"),n()(),e(10,"button",6),g("click",function(){return l.setTab("mvc")}),e(11,"span",4),t(12,"MVC"),n(),e(13,"span",5),t(14,"Express backend"),n()(),e(15,"button",7),g("click",function(){return l.setTab("mvp")}),e(16,"span",4),t(17,"MVP"),n(),e(18,"span",5),t(19,"Conceptual"),n()()(),x(20,y,96,3,"div",8)(21,P,99,3,"div",8)(22,E,97,3,"div",8),e(23,"div",9)(24,"h2",10),t(25,"Side-by-side comparison"),n(),e(26,"div",11)(27,"table",12)(28,"thead")(29,"tr"),i(30,"th"),e(31,"th")(32,"span",13),t(33,"MVC"),n()(),e(34,"th")(35,"span",14),t(36,"MVP"),n()(),e(37,"th")(38,"span",15),t(39,"MVVM"),n()()()(),e(40,"tbody")(41,"tr")(42,"td",16),t(43,"Middle layer"),n(),e(44,"td"),t(45,"Controller"),n(),e(46,"td"),t(47,"Presenter"),n(),e(48,"td"),t(49,"ViewModel"),n()(),e(50,"tr")(51,"td",16),t(52,"View update mechanism"),n(),e(53,"td"),t(54,"Controller renders View"),n(),e(55,"td"),t(56,"Presenter calls "),e(57,"code"),t(58,"view.render()"),n()(),e(59,"td"),t(60,"Data binding \u2014 automatic"),n()(),e(61,"tr")(62,"td",16),t(63,"Does middle layer reference View?"),n(),e(64,"td",17),t(65,"Partially"),n(),e(66,"td",18),t(67,"Yes \u2014 via interface"),n(),e(68,"td",19),t(69,"Never"),n()(),e(70,"tr")(71,"td",16),t(72,"Testability"),n(),e(73,"td"),t(74,"Medium"),n(),e(75,"td"),t(76,"High \u2014 mock the View interface"),n(),e(77,"td"),t(78,"High \u2014 ViewModel is a plain class"),n()(),e(79,"tr")(80,"td",16),t(81,"Data flow"),n(),e(82,"td"),t(83,"Mostly unidirectional"),n(),e(84,"td"),t(85,"Bidirectional"),n(),e(86,"td"),t(87,"Bidirectional via binding"),n()(),e(88,"tr")(89,"td",16),t(90,"Best for"),n(),e(91,"td"),t(92,"REST APIs, server-rendered HTML"),n(),e(93,"td"),t(94,"Android pre-Jetpack, WinForms"),n(),e(95,"td"),t(96,"SPA frameworks (Angular, Vue, WPF)"),n()(),e(97,"tr")(98,"td",16),t(99,"Used in this project"),n(),e(100,"td",18),t(101,"\u2713 Express backend"),n(),e(102,"td",19),t(103,"\u2014"),n(),e(104,"td",18),t(105,"\u2713 Angular frontend"),n()()()()()()()),c&2&&(r(),d("breadcrumbs",h(13,S)),r(4),m("active",l.activeTab==="mvvm"),s("aria-selected",l.activeTab==="mvvm"),r(5),m("active",l.activeTab==="mvc"),s("aria-selected",l.activeTab==="mvc"),r(5),m("active",l.activeTab==="mvp"),s("aria-selected",l.activeTab==="mvp"),r(5),p(20,l.activeTab==="mvvm"?20:-1),r(),p(21,l.activeTab==="mvc"?21:-1),r(),p(22,l.activeTab==="mvp"?22:-1))},dependencies:[C],styles:['.patterns-page[_ngcontent-%COMP%]{max-width:860px;margin:0 auto;display:flex;flex-direction:column;gap:1.5rem}.tabs-bar[_ngcontent-%COMP%]{display:flex;gap:.5rem;background:#f1f5f9;border-radius:12px;padding:.3rem;width:fit-content}.tab-btn[_ngcontent-%COMP%]{display:flex;flex-direction:column;align-items:center;gap:.1rem;padding:.55rem 1.4rem;border:none;background:transparent;border-radius:9px;cursor:pointer;transition:background .12s,color .12s}.tab-btn[_ngcontent-%COMP%]:hover:not(.active){background:#e2e8f0}.tab-btn.active[_ngcontent-%COMP%]{color:#fff}.tab-btn.tab-mvvm.active[_ngcontent-%COMP%]{background:#7c3aed}.tab-btn.tab-mvc.active[_ngcontent-%COMP%]{background:#2563eb}.tab-btn.tab-mvp.active[_ngcontent-%COMP%]{background:#d97706}.tab-acronym[_ngcontent-%COMP%]{font-size:.95rem;font-weight:800;letter-spacing:.04em;color:inherit}.tab-sub[_ngcontent-%COMP%]{font-size:.7rem;font-weight:500;color:var(--text-muted);white-space:nowrap}.active[_ngcontent-%COMP%]   .tab-sub[_ngcontent-%COMP%]{color:#ffffffbf}.overview-card[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:1.25rem;display:flex;flex-direction:column;gap:.85rem}.overview-header[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}.pattern-badge[_ngcontent-%COMP%]{display:inline-block;padding:.25rem .85rem;border-radius:6px;font-size:.85rem;font-weight:800;letter-spacing:.06em;color:#fff}.pattern-badge.badge-mvvm[_ngcontent-%COMP%]{background:#7c3aed}.pattern-badge.badge-mvc[_ngcontent-%COMP%]{background:#2563eb}.pattern-badge.badge-mvp[_ngcontent-%COMP%]{background:#d97706}.used-in[_ngcontent-%COMP%]{font-size:.82rem;color:var(--text-secondary);font-weight:600}.overview-desc[_ngcontent-%COMP%]{margin:0;font-size:.88rem;color:#475569;line-height:1.7}.overview-desc[_ngcontent-%COMP%]   strong[_ngcontent-%COMP%]{color:var(--text-primary)}.overview-desc[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{font-family:Cascadia Code,Fira Code,monospace;font-size:.82em;background:#f1f5f9;padding:.1em .35em;border-radius:3px;color:#334155}.key-principle[_ngcontent-%COMP%]{background:#f8fafc;border-left:3px solid #cbd5e1;border-radius:0 6px 6px 0;padding:.65rem .85rem;font-size:.85rem;color:#475569;line-height:1.6}.kp-label[_ngcontent-%COMP%]{display:block;font-size:.7rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:.3rem}.conceptual-note[_ngcontent-%COMP%]{display:flex;gap:.6rem;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:.65rem .85rem;font-size:.84rem;color:#92400e;line-height:1.5}.flow-wrap[_ngcontent-%COMP%]{background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:1.25rem 1.5rem;display:flex;flex-direction:column;gap:.5rem}.flow-row[_ngcontent-%COMP%], .flow-view-row[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}.flow-node[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:.5rem .85rem;font-size:.8rem;font-weight:600;color:#334155;text-align:center;line-height:1.4}.flow-node[_ngcontent-%COMP%]   small[_ngcontent-%COMP%]{display:block;font-size:.68rem;font-weight:400;color:var(--text-muted);margin-top:.1rem}.flow-node--vm[_ngcontent-%COMP%]{border-color:#7c3aed;color:#7c3aed}.flow-node--view[_ngcontent-%COMP%]{border-color:#0284c7;color:#0284c7}.flow-node--model[_ngcontent-%COMP%]{border-color:#059669;color:#059669}.flow-node--ctrl[_ngcontent-%COMP%]{border-color:#2563eb;color:#2563eb}.flow-node--pres[_ngcontent-%COMP%]{border-color:#d97706;color:#d97706}.flow-arrow[_ngcontent-%COMP%], .flow-arrow-left[_ngcontent-%COMP%]{font-size:1.1rem;color:var(--text-muted);flex-shrink:0}.flow-binding[_ngcontent-%COMP%]{font-size:.78rem;font-weight:700;color:#7c3aed;padding:0 .5rem}.flow-return[_ngcontent-%COMP%]{padding-left:.5rem}.flow-return-label[_ngcontent-%COMP%]{font-size:.72rem;color:var(--text-muted);margin-bottom:.15rem}.flow-return-arrow[_ngcontent-%COMP%]{font-size:.82rem;color:var(--text-muted);font-family:Cascadia Code,Fira Code,monospace}.layers[_ngcontent-%COMP%]{display:flex;flex-direction:column;gap:0}.layer-card[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden}.layer-card.layer-vm[_ngcontent-%COMP%]{border-top:3px solid #7c3aed}.layer-card.layer-view[_ngcontent-%COMP%]{border-top:3px solid #0284c7}.layer-card.layer-model[_ngcontent-%COMP%]{border-top:3px solid #059669}.layer-card.layer-ctrl[_ngcontent-%COMP%]{border-top:3px solid #2563eb}.layer-card.layer-pres[_ngcontent-%COMP%]{border-top:3px solid #d97706}.layer-header[_ngcontent-%COMP%]{padding:.85rem 1rem .6rem;display:flex;flex-direction:column;gap:.35rem}.layer-title-row[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.75rem;flex-wrap:wrap}.layer-badge[_ngcontent-%COMP%]{display:inline-block;padding:.2rem .7rem;border-radius:4px;font-size:.75rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:#fff}.layer-badge.badge-vm[_ngcontent-%COMP%]{background:#7c3aed}.layer-badge.badge-view[_ngcontent-%COMP%]{background:#0284c7}.layer-badge.badge-model[_ngcontent-%COMP%]{background:#059669}.layer-badge.badge-ctrl[_ngcontent-%COMP%]{background:#2563eb}.layer-badge.badge-pres[_ngcontent-%COMP%]{background:#d97706}.layer-file[_ngcontent-%COMP%]{font-family:Cascadia Code,Fira Code,monospace;font-size:.73rem;color:var(--text-muted)}.layer-file.hypothetical[_ngcontent-%COMP%]{font-style:italic}.layer-role[_ngcontent-%COMP%]{margin:0;font-size:.83rem;color:var(--text-secondary);line-height:1.5}.layer-connector[_ngcontent-%COMP%]{text-align:center;font-size:.78rem;color:var(--text-muted);font-style:italic;padding:.6rem 0;position:relative}.layer-connector[_ngcontent-%COMP%]:before{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;background:#e2e8f0;transform:translate(-50%);z-index:0}.layer-connector[_ngcontent-%COMP%]   span[_ngcontent-%COMP%], .layer-connector[_ngcontent-%COMP%]{position:relative;z-index:1}.code-block[_ngcontent-%COMP%]{background:#0f172a;padding:.85rem 1rem;margin:0;font-size:.76rem;font-family:Cascadia Code,Fira Code,monospace;line-height:1.7;overflow-x:auto;color:#94a3b8}.code-block[_ngcontent-%COMP%]   .co[_ngcontent-%COMP%]{color:#4b6279}.code-block[_ngcontent-%COMP%]   .kw[_ngcontent-%COMP%]{color:#c084fc}.code-block[_ngcontent-%COMP%]   .cn[_ngcontent-%COMP%]{color:#67e8f9}.code-block[_ngcontent-%COMP%]   .fn[_ngcontent-%COMP%]{color:#86efac}.code-block[_ngcontent-%COMP%]   .str[_ngcontent-%COMP%]{color:#fde68a}.code-block[_ngcontent-%COMP%]   .num[_ngcontent-%COMP%]{color:#fb923c}.code-block[_ngcontent-%COMP%]   .tag[_ngcontent-%COMP%]{color:#67e8f9}.compare-section[_ngcontent-%COMP%]{background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden}.compare-title[_ngcontent-%COMP%]{margin:0;padding:.85rem 1.25rem 0;font-size:.95rem;font-weight:700;color:var(--text-primary)}.compare-wrap[_ngcontent-%COMP%]{overflow-x:auto;padding:.75rem 0 0}.compare-table[_ngcontent-%COMP%]{width:100%;border-collapse:collapse;font-size:.83rem}.compare-table[_ngcontent-%COMP%]   th[_ngcontent-%COMP%], .compare-table[_ngcontent-%COMP%]   td[_ngcontent-%COMP%]{padding:.6rem 1rem;text-align:left;border-bottom:1px solid #f1f5f9;vertical-align:top}.compare-table[_ngcontent-%COMP%]   thead[_ngcontent-%COMP%]   th[_ngcontent-%COMP%]{background:#f8fafc;font-weight:700;padding-bottom:.75rem}.compare-table[_ngcontent-%COMP%]   tbody[_ngcontent-%COMP%]   tr[_ngcontent-%COMP%]:last-child   td[_ngcontent-%COMP%]{border-bottom:none}.compare-table[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{font-family:Cascadia Code,Fira Code,monospace;font-size:.82em;background:#f1f5f9;padding:.1em .35em;border-radius:3px;color:#334155}.row-label[_ngcontent-%COMP%]{color:#334155;font-weight:600;white-space:nowrap}.col-head[_ngcontent-%COMP%]{display:inline-block;padding:.2rem .75rem;border-radius:5px;font-size:.8rem;font-weight:800;letter-spacing:.05em;color:#fff}.col-head.badge-mvc[_ngcontent-%COMP%]{background:#2563eb}.col-head.badge-mvp[_ngcontent-%COMP%]{background:#d97706}.col-head.badge-mvvm[_ngcontent-%COMP%]{background:#7c3aed}.cell-yes[_ngcontent-%COMP%]{color:#16a34a;font-weight:600}.cell-no[_ngcontent-%COMP%]{color:#94a3b8}.cell-partial[_ngcontent-%COMP%]{color:#d97706;font-weight:600}']})}}return o})();var T=[{path:"",component:M}];export{T as PATTERNS_ROUTES};
