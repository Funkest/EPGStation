// started by e2e.js. Mirakurun never answers the first update of all programmes: the next one has to run all the same (#751)
require('/app/node_modules/reflect-metadata');
const { EventEmitter } = require('events'), Updater = require('/app/dist/model/epgUpdater/EPGUpdater').default;
let calls = 0;
const manage = Object.assign(new EventEmitter(), { updateAll: () => ++calls === 1 ? new Promise(() => { }) : Promise.resolve() });
const u = new Updater({ getLogger: () => ({ system: { info() { }, error() { } } }) }, { getConfig: () => ({}) }, manage), T0 = Date.now();
Updater.UPDATE_ALL_TIMEOUT = 2000;
const first = u.updateAll().then(() => 'done', e => e.message), second = u.updateAll();
const giveUp = setTimeout(() => { console.log('update without an answer: the next one did not run'); process.exit(1); }, 8000);
Promise.all([first, second]).then(([f]) => {
  clearTimeout(giveUp); const ok = calls === 2 && f === 'EPGUpdateAllTimeoutError';
  console.log('update without an answer:', f, 'then the next one after', Date.now() - T0, 'ms'); process.exit(ok ? 0 : 1);
});
