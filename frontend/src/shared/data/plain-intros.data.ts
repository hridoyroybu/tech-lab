// Beginner-first explanations shown at the top of each concept page
// (see shared/components/plain-intro). Rules for this file:
//  - everyday words first, technical words only after they are explained
//  - one analogy per topic, kept short
//  - every term the page leans on gets a one-line meaning

export interface PlainIntro {
  /** 2-3 sentences with an everyday analogy. */
  simple: string;
  /** The real problem this topic solves. */
  problem: string;
  /** Words the page uses, in plain language. */
  terms: { term: string; meaning: string }[];
  /** The few things worth remembering. */
  takeaways: string[];
  /** The mistake beginners make most often. */
  mistake?: string;
}

export const PLAIN_INTROS: Record<string, PlainIntro> = {
  // ── Web fundamentals ─────────────────────────────────────────
  internet: {
    simple:
      'Opening a website is like sending a letter and getting a reply. First you look up the street address of the house (DNS), then you knock and agree how to talk (TCP), lock the conversation so nobody can listen in (TLS), ask for the page (HTTP request), and the server sends it back (HTTP response). Your browser then turns that reply into what you see.',
    problem:
      'Computers find each other by numbers (IP addresses), not names, and the network between them is shared, unreliable and full of strangers. These steps make sure you reach the right computer, nothing gets lost, and nobody can read or change what you send.',
    terms: [
      { term: 'IP address', meaning: 'The number that identifies a computer on the internet, like 93.184.216.34. The "street address".' },
      { term: 'DNS', meaning: 'The internet\'s phone book: turns a name like example.com into an IP address.' },
      { term: 'TCP', meaning: 'Rules that make delivery reliable: data arrives complete and in order, lost pieces are re-sent.' },
      { term: 'TLS / HTTPS', meaning: 'Encryption for the connection. HTTPS is simply HTTP sent through TLS. The padlock in the browser.' },
      { term: 'HTTP', meaning: 'The language of the web: "GET /page please" and "200 OK, here it is".' },
      { term: 'Port', meaning: 'A door number on a computer. Websites use 443 for HTTPS and 80 for plain HTTP.' },
      { term: 'Packet', meaning: 'A small chunk of data. Big messages are cut into many packets and put back together.' },
    ],
    takeaways: [
      'Every page load is: find the address, connect, secure, ask, answer, draw.',
      'Most of these steps are cached, so the second visit is much faster than the first.',
      'HTTPS protects what you send, not which website you visit (the name can still be seen).',
    ],
    mistake: 'Thinking "the internet" and "the web" are the same thing. The internet is the roads; the web (HTTP) is one kind of traffic on them, next to email, games, video calls and more.',
  },

  browser: {
    simple:
      'A browser is like a builder that receives a blueprint (HTML), a style guide (CSS) and instructions (JavaScript), then builds the page on your screen. It first lists all the parts, works out how they should look, measures where each one goes, and finally paints the pixels.',
    problem:
      'Pages are text files, but you see a picture you can click. The browser has to turn text into pixels quickly, and redo work every time something changes. Knowing the steps tells you why a page is slow and what to fix.',
    terms: [
      { term: 'DOM', meaning: 'The browser\'s in-memory tree of the page elements. JavaScript changes the DOM, not the HTML file.' },
      { term: 'CSSOM', meaning: 'The same idea for styles: every CSS rule organised so the browser knows how each element should look.' },
      { term: 'Render tree', meaning: 'Only the visible elements, each with its final style.' },
      { term: 'Layout (reflow)', meaning: 'Working out the exact size and position of every box.' },
      { term: 'Paint / composite', meaning: 'Drawing the pixels, then stacking the layers into the final picture.' },
      { term: 'Main thread', meaning: 'The single worker that runs JavaScript and most page work. If it is busy, clicks wait.' },
      { term: 'TTFB', meaning: 'Time To First Byte: how long until the server starts answering.' },
    ],
    takeaways: [
      'HTML builds the structure, CSS decides the look, JavaScript changes things later.',
      'Big CSS and scripts in the <head> delay the first picture.',
      'Animating transform and opacity is cheap; changing size or position forces new layout.',
    ],
    mistake: 'Putting <script> tags without defer in the <head>. The browser stops building the page until each script downloads and runs.',
  },

  'dns-tls': {
    simple:
      'Two things happen before any page data moves. DNS is the phone book: it finds the number (IP address) for the name you typed, asking more and more specific directories until one knows. TLS is the secure handshake: the server shows an ID card (certificate) signed by someone your browser trusts, and both sides agree on a secret key that nobody listening can learn.',
    problem:
      'Without DNS you would have to remember numbers for every site. Without TLS anyone on the same Wi-Fi, your internet provider or a hacked router could read your passwords or swap the page for a fake one.',
    terms: [
      { term: 'Resolver', meaning: 'The server (often your ISP\'s, or 1.1.1.1 / 8.8.8.8) that looks up names for you and remembers answers.' },
      { term: 'Root / TLD / authoritative', meaning: 'The directory levels: root knows where ".com" lives, .com knows who runs example.com, that server has the real answer.' },
      { term: 'TTL', meaning: 'Time To Live: how many seconds an answer may be remembered before asking again.' },
      { term: 'Certificate', meaning: 'The server\'s ID card: which domain it is for, its public key, valid dates, and who signed it.' },
      { term: 'CA (Certificate Authority)', meaning: 'A trusted organisation that signs certificates, like a passport office. Browsers ship with a list of them.' },
      { term: 'Handshake', meaning: 'The short greeting where both sides prove identity and agree on encryption keys.' },
      { term: 'Key exchange', meaning: 'A clever bit of maths that lets two sides end up with the same secret without ever sending it.' },
    ],
    takeaways: [
      'DNS answers are cached at many levels, so changes can take up to the TTL to reach everyone.',
      'The padlock means "encrypted and this is really the named site", not "this site is honest".',
      'Certificates expire on purpose and should renew automatically.',
    ],
    mistake: 'Setting a long TTL (a day) and then moving servers: some users keep going to the old address until their cached answer expires.',
  },

  http: {
    simple:
      'HTTP is a simple question-and-answer format. The browser sends a request ("GET this page, I accept HTML, here is my login cookie") and the server sends a response ("200 OK, here is the page"). HTTPS is exactly the same conversation, just inside a locked, encrypted envelope.',
    problem:
      'Millions of different browsers, apps and servers need to understand each other. HTTP is the shared, predictable format that makes any client talk to any server.',
    terms: [
      { term: 'Method', meaning: 'What you want to do: GET (read), POST (create / do something), PUT (replace), PATCH (change part), DELETE (remove).' },
      { term: 'Status code', meaning: 'A 3-digit result: 2xx worked, 3xx go elsewhere, 4xx you made a mistake, 5xx the server failed.' },
      { term: 'Header', meaning: 'A labelled note on the request or response, like Content-Type: application/json or Authorization.' },
      { term: 'Body', meaning: 'The actual content: HTML, JSON, an image. GET requests usually have none.' },
      { term: 'Cookie', meaning: 'A small piece of data the server asks the browser to send back on every request, often a login session.' },
      { term: 'Redirect', meaning: 'A 301/302 answer meaning "it moved, go here instead".' },
    ],
    takeaways: [
      'Pick the method by meaning: GET must never change data.',
      '401 means "who are you?" (not logged in); 403 means "I know you, but no".',
      'HTTPS changes nothing about the messages, only that nobody else can read them.',
    ],
    mistake: 'Returning 200 OK with { "error": "..." } in the body. Clients, caches and monitoring trust the status code, so errors should use 4xx or 5xx.',
  },

  'http-versions': {
    simple:
      'All HTTP versions say the same things; they differ in how the traffic moves. HTTP/1.1 is a few single-lane roads: each car waits for the one in front. HTTP/2 is one wide road where many cars drive side by side, but one accident still stops everybody. HTTP/3 gives every car its own lane, so one problem only stops that one car.',
    problem:
      'A modern page needs dozens or hundreds of files. The way they share the connection decides how fast the page appears, especially on slow or lossy mobile networks.',
    terms: [
      { term: 'Connection', meaning: 'An open line between browser and server. Setting one up costs a few round trips.' },
      { term: 'Round trip (RTT)', meaning: 'The time for a message to reach the server and the answer to come back.' },
      { term: 'Multiplexing', meaning: 'Sending many requests at the same time over one connection.' },
      { term: 'Head-of-line blocking', meaning: 'When one slow or lost item holds up everything queued behind it.' },
      { term: 'QUIC', meaning: 'The new transport under HTTP/3. Runs over UDP and handles each stream independently.' },
      { term: 'Packet loss', meaning: 'Pieces of data that never arrive and must be re-sent. Common on mobile and Wi-Fi.' },
    ],
    takeaways: [
      'HTTP/1.1: about 6 connections per site, files queue behind each other.',
      'HTTP/2: one connection, many streams, but a lost packet pauses all of them.',
      'HTTP/3: lost packets only pause their own stream, and setup needs fewer round trips.',
    ],
    mistake: 'Keeping HTTP/1.1-era tricks (domain sharding, giant bundled sprite files) on HTTP/2 or HTTP/3. They now make things slower, not faster.',
  },

  // ── Security ─────────────────────────────────────────────────
  'api-security': {
    simple:
      'An API is the front door to your data. Security is a set of habits for that door: check who is knocking (auth), check what they hand you (validation), do not shout your secrets back when something breaks (safe errors), stop anyone knocking a thousand times a second (rate limits), only let trusted websites read the answers (CORS), and always talk through a locked line (HTTPS).',
    problem:
      'Anyone on the internet can call your API with any data, as often as they like, using tools far more flexible than your own frontend. The server must assume every request might be hostile.',
    terms: [
      { term: 'Authentication', meaning: 'Proving who you are (login, token).' },
      { term: 'Authorization', meaning: 'Checking what you are allowed to do once we know who you are.' },
      { term: 'Bearer token', meaning: 'A string sent in the Authorization header that works like a ticket: whoever holds it gets in.' },
      { term: 'Validation', meaning: 'Checking the shape and values of input (types, ranges, lengths) before using it.' },
      { term: 'Rate limit', meaning: 'A cap on how many requests a user or IP can make in a time window.' },
      { term: 'CORS', meaning: 'Browser rules saying which other websites may read your API\'s responses with JavaScript.' },
      { term: 'HSTS', meaning: 'A header telling browsers "always use HTTPS for this site from now on".' },
    ],
    takeaways: [
      'Never trust the client, even your own frontend: check everything on the server.',
      'Secrets go in headers, never in URLs (URLs end up in logs and history).',
      'Users see a short safe error; the full details go to your logs.',
    ],
    mistake: 'Treating CORS as security. CORS only limits browsers; curl, scripts and other servers ignore it completely. You still need real authentication.',
  },

  hashing: {
    simple:
      'A hash is a fingerprint for data. Feed in any text or file and you get a short, fixed-length code. The same input always gives the same fingerprint, a tiny change gives a completely different one, and you cannot rebuild the original from the fingerprint.',
    problem:
      'We often need to check data without storing or sending the data itself: has this download been changed? does this password match? is this the same file? Hashes answer those questions quickly and safely.',
    terms: [
      { term: 'Hash / digest', meaning: 'The fixed-length fingerprint, usually shown as hex characters.' },
      { term: 'SHA-256', meaning: 'A widely used, secure hash function. Its fingerprint is 256 bits (64 hex characters).' },
      { term: 'One-way', meaning: 'Easy to compute, practically impossible to reverse.' },
      { term: 'Collision', meaning: 'Two different inputs with the same hash. Good hash functions make this practically impossible.' },
      { term: 'Avalanche effect', meaning: 'Changing one character flips about half of the output bits.' },
      { term: 'Salt', meaning: 'Random extra data added to each password before hashing so identical passwords get different hashes.' },
      { term: 'HMAC', meaning: 'A hash mixed with a secret key, used to prove a message came from someone who knows the key.' },
    ],
    takeaways: [
      'Hashing is not encryption: there is no key to "unhash".',
      'For passwords use slow hashes made for it (bcrypt, Argon2), never plain SHA-256.',
      'MD5 and SHA-1 are broken for security; use SHA-256 or better.',
    ],
    mistake: 'Storing passwords with fast hashes like SHA-256 and no salt. Attackers can try billions of guesses per second and reuse precomputed tables.',
  },

  // ── Frontend ─────────────────────────────────────────────────
  a11y: {
    simple:
      'Accessibility (often written a11y, because there are 11 letters between the a and the y) means making sure everyone can use your site: people who are blind and use a screen reader, people who only use a keyboard, people with low vision or colour blindness, and people with shaky hands. It is mostly about using the right HTML and not breaking what the browser already gives you for free.',
    problem:
      'About 1 in 6 people live with a disability, and many more have temporary ones (a broken arm, bright sunlight on the screen). A site that only works with a mouse and perfect eyesight shuts them out, and in many countries that is also illegal.',
    terms: [
      { term: 'Screen reader', meaning: 'Software that reads the page aloud and lets blind users navigate by headings, links and buttons.' },
      { term: 'Semantic HTML', meaning: 'Using the element that means the thing: <button> for buttons, <nav> for navigation, <h1> for the main title.' },
      { term: 'ARIA', meaning: 'Extra attributes that describe roles and states to assistive tech, used when HTML alone cannot.' },
      { term: 'Focus', meaning: 'Which element the keyboard is currently on. Must always be visible.' },
      { term: 'Contrast ratio', meaning: 'How different text colour is from its background. Normal text needs at least 4.5 : 1.' },
      { term: 'Alt text', meaning: 'A short description of an image, read aloud instead of the picture.' },
    ],
    takeaways: [
      'Try your page with only the Tab and Enter keys.',
      'Native HTML elements are accessible by default; custom divs are not.',
      'Never use colour as the only way to show meaning.',
    ],
    mistake: 'Making a <div> clickable instead of using a <button>. It cannot be reached with the keyboard and screen readers do not announce it as a button.',
  },

  debounce: {
    simple:
      'Some events fire many times per second: every key press, every scroll pixel. Debounce is like a lift door that waits until people stop walking in before closing: it runs your code only after things go quiet. Throttle is like a metronome: it runs your code at most once every so often, no matter how busy it gets.',
    problem:
      'Calling a search API on every key press, or recalculating layout on every scroll event, wastes the network and freezes the page. These two techniques cut hundreds of calls down to a handful.',
    terms: [
      { term: 'Event', meaning: 'Something that happens in the page: a key press, scroll, resize, click.' },
      { term: 'Debounce', meaning: 'Wait until the events stop for X ms, then run once.' },
      { term: 'Throttle', meaning: 'Run at most once every X ms while events keep coming.' },
      { term: 'Delay / window', meaning: 'The X milliseconds both techniques use.' },
    ],
    takeaways: [
      'Search boxes and auto-save: debounce (you want the final value).',
      'Scroll, resize, drag, mouse-move: throttle (you want regular updates).',
      'Around 200-400 ms feels instant to people while saving most of the work.',
    ],
    mistake: 'Creating a new debounced function on every render or event. Each copy has its own timer, so nothing is ever actually debounced.',
  },

  storage: {
    simple:
      'Browsers give websites a few small "drawers" to keep data on your device. localStorage is a drawer that stays until you empty it. sessionStorage is a drawer that is emptied when you close the tab. Cookies are notes the browser automatically hands to the server with every request. IndexedDB is a big filing cabinet for larger, structured data.',
    problem:
      'Websites need to remember things between page loads (theme, cart, login session, offline data) without asking the server every time. Each storage type fits a different job and has different security risks.',
    terms: [
      { term: 'Origin', meaning: 'Scheme + domain + port (https://example.com:443). Storage is private to each origin.' },
      { term: 'localStorage', meaning: 'Simple key/value text, kept forever, about 5 MB, readable by any script on the page.' },
      { term: 'sessionStorage', meaning: 'Same as localStorage but per tab, cleared when the tab closes.' },
      { term: 'Cookie', meaning: 'Small data sent with every matching request. Can be HttpOnly (JavaScript cannot read it).' },
      { term: 'IndexedDB', meaning: 'A real database inside the browser for large or structured data, works offline.' },
      { term: 'XSS', meaning: 'Cross-site scripting: an attacker\'s script running on your page, which can read localStorage.' },
    ],
    takeaways: [
      'Preferences and drafts: localStorage. One-tab state: sessionStorage.',
      'Login sessions: HttpOnly, Secure, SameSite cookies.',
      'Large or offline data: IndexedDB.',
    ],
    mistake: 'Storing login tokens in localStorage. Any injected script (XSS) can read and steal them; an HttpOnly cookie cannot be read by JavaScript at all.',
  },

  'event-loop': {
    simple:
      'JavaScript has one worker, like a single cashier. It handles one customer (task) at a time and never stops in the middle. Slow jobs like timers and network calls are handed to helpers in the back; when they finish, they put a note in a queue. Whenever the cashier is free, they first handle all the urgent notes (promises), then take the next normal note (timers, clicks).',
    problem:
      'With only one worker, a slow job would freeze everything. The event loop lets JavaScript wait for many things at once without blocking, as long as each piece of code finishes quickly.',
    terms: [
      { term: 'Call stack', meaning: 'What the worker is doing right now (function calls stacked on top of each other).' },
      { term: 'Web APIs', meaning: 'The browser\'s helpers that run timers, network requests and events outside JavaScript.' },
      { term: 'Task (macrotask) queue', meaning: 'Waiting callbacks from setTimeout, clicks, network events. One is taken per loop.' },
      { term: 'Microtask queue', meaning: 'Higher-priority waiting callbacks: promise .then and the code after await. All are run before the next task.' },
      { term: 'async / await', meaning: 'A nicer way to write promise code. await pauses only that function, not the whole page.' },
    ],
    takeaways: [
      'Code that is already running always finishes before any callback starts.',
      'Ready promise callbacks run before setTimeout(…, 0) callbacks.',
      'A long loop blocks everything: clicks, timers and screen updates all wait.',
    ],
    mistake: 'Expecting setTimeout(fn, 0) to run immediately. It runs only after the current code and all pending promise callbacks are done.',
  },

  'web-workers': {
    simple:
      'Normally all your JavaScript runs on the same thread that draws the page and reacts to clicks. A Web Worker is a second worker in a separate room: you send it a heavy job by message, it works while the page stays smooth, and it sends the answer back by message.',
    problem:
      'Heavy calculations (image processing, big data parsing, encryption) on the main thread freeze the page: buttons do not respond and animations stop. Workers move that work off the main thread.',
    terms: [
      { term: 'Main thread', meaning: 'The single thread that runs page JavaScript, layout and painting.' },
      { term: 'Thread', meaning: 'An independent line of work that can run at the same time as others.' },
      { term: 'postMessage', meaning: 'How the page and a worker talk: they send each other messages.' },
      { term: 'Structured clone', meaning: 'Messages are copied, not shared, so the two sides never edit the same object.' },
      { term: 'Transferable', meaning: 'Large binary data (ArrayBuffer) can be moved instead of copied, which is instant.' },
      { term: 'Service Worker', meaning: 'A different thing: a background script for offline caching and push, not for heavy maths.' },
    ],
    takeaways: [
      'Use a worker for CPU-heavy work that takes more than about 50 ms.',
      'Workers cannot touch the DOM; send the result back and let the page update.',
      'Waiting for the network does not need a worker: it does not block the main thread anyway.',
    ],
    mistake: 'Sending huge objects back and forth on every message. Copying them can cost more than the work saved; transfer buffers instead.',
  },

  'memory-leaks': {
    simple:
      'JavaScript cleans up memory automatically: anything your code can no longer reach is thrown away (garbage collection). A leak happens when your code accidentally keeps holding something it no longer needs, like a forgotten timer or a list that only grows, so it can never be thrown away.',
    problem:
      'Leaks are invisible at first. Over minutes or hours a tab gets slower, uses gigabytes of memory, and finally crashes. Single-page apps are especially at risk because the page is never reloaded.',
    terms: [
      { term: 'Garbage collector (GC)', meaning: 'The part of the JavaScript engine that frees memory nobody can reach any more.' },
      { term: 'Reference', meaning: 'A way your code can still reach an object (a variable, array entry, listener, closure).' },
      { term: 'Event listener', meaning: 'A function attached to an event. It keeps everything it uses alive until removed.' },
      { term: 'Detached DOM node', meaning: 'An element removed from the page but still referenced from JavaScript.' },
      { term: 'Closure', meaning: 'A function that remembers the variables around it, keeping them alive.' },
      { term: 'Heap snapshot', meaning: 'A DevTools picture of everything in memory, used to find what is leaking.' },
    ],
    takeaways: [
      'Everything you start (listener, timer, subscription), you must also stop.',
      'In Angular, clean up in ngOnDestroy or use takeUntilDestroyed.',
      'Find leaks with DevTools > Memory: take snapshots and compare.',
    ],
    mistake: 'Adding event listeners with anonymous functions. Without a saved reference you can never remove them.',
  },

  // ── Data ─────────────────────────────────────────────────────
  'dataflow-hub': {
    simple:
      'Think of a dry cleaner. You hand in your clothes, get a ticket, and go home. The cleaning happens in the back, and later you check the ticket to see if it is ready. DataFlow Hub does the same with CSV files: the upload gives you a ticket (a job), a worker in the back checks every row, and the page shows the progress.',
    problem:
      'Checking a big file (say 500,000 customers) takes a while. If the web server did it while the browser waits, the request would time out, the server would be busy for everyone else, and a crash halfway would lose the work. So the server only saves the file and answers at once; the slow part runs separately, survives crashes, and is retried when something fails.',
    terms: [
      { term: 'CSV', meaning: 'A text file that is a table: one line per row, values separated by commas (or semicolons).' },
      { term: 'Job', meaning: 'One upload and the work to do on it. It has a status: queued, processing, completed, failed…' },
      { term: 'Queue', meaning: 'A waiting line of jobs, kept in Redis (BullMQ). The API puts jobs in; workers take them out.' },
      { term: 'Worker', meaning: 'A separate program that takes jobs from the queue and does the slow work. If it is off, jobs just wait.' },
      { term: 'Valid / invalid rows', meaning: 'The result: one file with the good rows, one with the bad rows and the reason for each.' },
      { term: 'Retry', meaning: 'If a job fails for a passing reason (database busy), it is tried again later. A broken file is not retried.' },
      { term: 'Idempotency key', meaning: 'A unique id per upload click. If the same upload arrives twice (double click, network retry), only one job is made.' },
    ],
    takeaways: [
      'Answer fast, work later: slow work does not belong inside the web request.',
      'Running a job twice must be safe, because crashes and retries make it happen.',
      'One bad row should never sink the whole file.',
    ],
    mistake: 'Doing the heavy work inside the upload request. It works with 10 rows and falls over with 100,000.',
  },

  normalization: {
    simple:
      'Normalization means storing each fact in exactly one place. Instead of writing a customer\'s address on every order they make, you write it once in a customers table and let orders point to it. Then a change needs one edit, not many.',
    problem:
      'When the same fact is copied in many rows, copies drift apart (Alice lives in two cities at once), deleting one thing destroys another (deleting Bob\'s only order deletes Bob), and you cannot add some things at all (a product with no orders yet).',
    terms: [
      { term: 'Table / row / column', meaning: 'A table is like a spreadsheet: rows are records, columns are fields.' },
      { term: 'Primary key (PK)', meaning: 'The column (or columns) that uniquely identifies a row, like order_id.' },
      { term: 'Foreign key (FK)', meaning: 'A column that points to another table\'s primary key, like orders.customer_id.' },
      { term: 'Dependency (A → B)', meaning: 'Knowing A tells you B. Knowing an email tells you the customer\'s name.' },
      { term: '1NF / 2NF / 3NF', meaning: 'Three levels of tidiness: one value per cell; depend on the whole key; depend only on the key.' },
      { term: 'Anomaly', meaning: 'A bug caused by duplicated data when inserting, updating or deleting.' },
      { term: 'Denormalization', meaning: 'Deliberately copying data again for speed, once you know why and how to keep it right.' },
    ],
    takeaways: [
      '1NF: one value per cell, no comma-separated lists.',
      '2NF: every column depends on the whole key, not part of it.',
      '3NF: every column depends on the key directly, not through another column.',
    ],
    mistake: 'Denormalizing "for performance" before measuring anything. Start normalized; copy data only when a slow query proves you need it.',
  },

  'orm-lab': {
    simple:
      'A database only understands SQL. An ORM (Object-Relational Mapper) is a translator: you write code with normal objects and methods, like prisma.user.findMany(...), and it writes the SQL for you. The database still runs SQL in the end.',
    problem:
      'Writing raw SQL strings everywhere is repetitive, easy to get wrong, and not checked by your editor. ORMs give type safety, less boilerplate and safe parameters, at the cost of sometimes hiding slow queries.',
    terms: [
      { term: 'SQL', meaning: 'The language databases speak: SELECT, INSERT, UPDATE, DELETE.' },
      { term: 'ORM', meaning: 'A library that maps tables to classes/objects and writes SQL for you.' },
      { term: 'Prisma', meaning: 'A popular TypeScript ORM with a schema file and fully typed queries.' },
      { term: 'Model / schema', meaning: 'The description of your tables and how they relate.' },
      { term: 'Migration', meaning: 'A versioned script that changes the database structure, run in order.' },
      { term: 'N+1 problem', meaning: 'One query for a list, then one more query per item: easy to cause with ORMs.' },
    ],
    takeaways: [
      'An ORM is a convenience, not a replacement for understanding SQL.',
      'Always check the SQL it generates for important or slow pages.',
      'Use raw SQL for complex reports; the ORM for everyday CRUD.',
    ],
    mistake: 'Loading related data inside a loop (N+1). Ask the ORM to include the relation in one query instead.',
  },

  // ── Architecture ─────────────────────────────────────────────
  patterns: {
    simple:
      'MVC, MVP and MVVM are three ways to split an app into parts so each part has one job. All three keep the data and rules (Model) away from the screen (View). They differ in the middle piece: who reacts to the user and who updates the screen.',
    problem:
      'If screen code, business rules and database code are mixed in one file, every change risks breaking something else and nothing can be tested on its own. A clear split keeps code understandable as it grows.',
    terms: [
      { term: 'Model', meaning: 'The data and business rules. Knows nothing about screens or HTTP.' },
      { term: 'View', meaning: 'What the user sees: an HTML template, or JSON in an API.' },
      { term: 'Controller (MVC)', meaning: 'Receives a request, asks the model, picks the view. Express route handlers work like this.' },
      { term: 'Presenter (MVP)', meaning: 'Tells a passive view exactly what to show by calling its methods.' },
      { term: 'ViewModel (MVVM)', meaning: 'Holds state the view binds to; the screen updates automatically. Angular components work like this.' },
      { term: 'Data binding', meaning: 'The framework keeps the screen in sync with the data for you.' },
    ],
    takeaways: [
      'This project uses MVC on the backend (Express) and MVVM on the frontend (Angular).',
      'The goal of all three is the same: keep business rules out of the UI.',
      'These are app-structure patterns, different from the 12 "GoF" design patterns.',
    ],
    mistake: 'Putting database queries and business rules in controllers or components. They should only coordinate; the real logic belongs in services/models.',
  },

  'design-patterns': {
    simple:
      'Design patterns are proven, named solutions to problems that come up again and again in code, like recipes. "Observer" is the recipe for "tell everyone who is interested when something changes"; "Strategy" is "swap how something is done without changing who uses it". Knowing the names lets developers describe a design in one word.',
    problem:
      'Many design problems have been solved thousands of times. Patterns save you from reinventing them badly and give a team a shared vocabulary. The 12 here come from the 1994 "Gang of Four" (GoF) book.',
    terms: [
      { term: 'Creational patterns', meaning: 'How objects get created: Singleton, Factory, Builder, Prototype.' },
      { term: 'Structural patterns', meaning: 'How objects fit together: Adapter, Decorator, Facade, Proxy.' },
      { term: 'Behavioral patterns', meaning: 'How objects talk and share work: Observer, Strategy, Command, State.' },
      { term: 'Interface', meaning: 'A promise of which methods an object has, without saying how they work.' },
      { term: 'UML diagram', meaning: 'A standard box-and-arrow drawing of classes and how they relate.' },
      { term: 'Composition', meaning: 'Building behaviour by combining objects instead of inheriting from a parent class.' },
    ],
    takeaways: [
      'Learn the problem first. If you do not have the problem, you do not need the pattern.',
      'You already use many: event listeners are Observer, middleware chains and wrappers are close to Decorator.',
      'Use a pattern when it removes real complexity, not to look clever.',
    ],
    mistake: 'Forcing patterns into simple code. Three classes and an interface for something a single function could do is worse, not better.',
  },

  'low-level-design': {
    simple:
      'Think of a restaurant. High level design says: we need a kitchen, a bar and a cash desk. Low level design looks inside the kitchen: who cooks, who washes, who calls "order ready", and what each person must know to do the job. In code these people are classes.',
    problem:
      'Without a plan, one class ends up doing everything. The first version is quick, but every later wish ("free parking on Sunday") breaks something else. A good low level design gives every rule one home, so you know where to change it.',
    terms: [
      { term: 'Class', meaning: 'A plan for things of the same kind: what they remember and what they can do.' },
      { term: 'Interface', meaning: 'A promise: "I can do this", without saying how. Like a power socket: it does not care what you plug in.' },
      { term: 'Class diagram', meaning: 'A picture of the classes and how they are connected.' },
      { term: 'Sequence diagram', meaning: 'A picture of who calls whom, from top to bottom in time.' },
      { term: 'State diagram', meaning: 'A picture of the life of one thing: free → held → booked.' },
      { term: 'UML', meaning: 'The official drawing language for these pictures. You need only a small part of it.' },
    ],
    takeaways: [
      'Ask first, draw second, code last.',
      'A class needs something to remember and a rule to guard. Otherwise it is only data.',
      'A design is good when a new wish means few edits.',
    ],
    mistake: 'Making a class for every noun in the text. Three good classes are better than twelve empty ones.',
  },

  solid: {
    simple:
      'Principles are rules of thumb for code that is easy to change. SOLID says how to cut code into parts: one job per part, add instead of edit, keep promises, small promises, and depend on promises instead of tools. KISS, YAGNI and DRY keep you from overdoing it: choose the simple way, build only what is needed today, and write every rule down once.',
    problem:
      'Code is changed far more often than it is written. Without principles, a small wish touches ten files and breaks two of them. With too many principles, you need ten files to say hello. This page shows both sides.',
    terms: [
      { term: 'KISS', meaning: 'Keep It Simple: of two ways that work, take the one that is easier to read.' },
      { term: 'YAGNI', meaning: 'You Aren\'t Gonna Need It: do not build for a future that may never come.' },
      { term: 'DRY', meaning: 'Don\'t Repeat Yourself: every rule lives in exactly one place.' },
      { term: 'S: Single Responsibility', meaning: 'A class should have one reason to change: it serves one job or one group of users.' },
      { term: 'O: Open/Closed', meaning: 'Add new behaviour by adding new code (a new class), not by editing working code.' },
      { term: 'L: Liskov Substitution', meaning: 'Anywhere a parent type is used, a child type must work too, without surprises.' },
      { term: 'I: Interface Segregation', meaning: 'Many small interfaces beat one big one; nobody should implement methods they do not need.' },
      { term: 'D: Dependency Inversion', meaning: 'Business code depends on an interface (e.g. PaymentGateway), and the real tool is plugged in from outside.' },
      { term: 'Dependency injection', meaning: 'Passing a class the things it needs instead of letting it create them. Angular does this for you.' },
    ],
    takeaways: [
      'All of them answer one question: how much must I touch when something changes?',
      'SOLID pushes you to split, KISS and YAGNI pull you back. You need both.',
      'They are guidelines; apply them where code actually changes often.',
    ],
    mistake: 'Splitting everything into tiny classes and interfaces "for SOLID" before there is any need. Over-design is as hard to change as a big tangle.',
  },
};
