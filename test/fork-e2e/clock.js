// started by e2e.js. the clock is set forward while a reservation waits (#713): the recording has to begin by the new clock
// counts from the monotonic clock, because the real one may jump during the test (WSL: by 3 s, several times a minute)
const Real = Date, HOUR = 3600e3, T0 = Date.now() - performance.now(); let off = 0; const now = () => T0 + performance.now() + off;
global.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
require('/app/node_modules/reflect-metadata');
const Recorder = require('/app/dist/model/operator/recording/RecorderModel').default, r = Object.create(Recorder.prototype);
const startAt = Date.now() + HOUR; r.log = { system: { info() { }, error() { } } }; r.timerId = null;
// 3 s: PREP_TIME as shortened by run.sh
r.prepRecord = () => { const late = Date.now() - (startAt - 3000); console.log('clock set forward: began', late, 'ms late'); process.exit(late >= 0 && late < 1000 ? 0 : 1); };
r.setTimer({ id: 1, startAt, endAt: startAt + HOUR, isSkip: false, isOverlap: false }, true);
setTimeout(() => { off = HOUR - 15000; }, 1000);
setTimeout(() => { console.log('clock set forward: did not begin'); process.exit(1); }, 25000);
