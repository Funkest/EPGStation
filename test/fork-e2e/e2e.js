// started by run.sh in a container, /app = EPGStation
// plays a Mirakurun with invented services, makes reservations, restarts EPGStation before they begin, and checks what gets recorded
const http = require('http'), fs = require('fs'), cp = require('child_process');
const wait = ms => new Promise(r => setTimeout(r, ms));
const T0 = Date.now(), S = T0 + 55000, sec = t => ((t - S) / 1000).toFixed(0);
const NID = 1, SIDS = [101, 102, 103, 104, 105, 106, 107, 108];
const P = [ // name, duration, how the stream request is answered (n: request count, t: ms from the start)
  ['normal', 25, (n, t) => t < 0 ? 'wait' : 'ok'], ['hangs once', 45, (n, t) => n === 1 ? 'never' : 'ok'],
  ['starts 35 s late', 70, (n, t) => t < 35000 ? 'wait' : 'ok'], ['no tuner', 40, () => '503'],
  ['never answers', 25, () => 'never'], ['never answers, deleted', 60, () => 'never'], ['refused twice', 40, n => n <= 2 ? 'drop' : 'ok'],
].map(([name, d, f], i) => ({ name, d: d * 1000, f, id: NID * 1e10 + SIDS[i] * 1e5 + 100 + i, sid: SIDS[i], eid: 100 + i, n: 0, at: [] }));
const TIMED = { name: 'time-specified', sid: SIDS[7], n: 0, at: [], f: () => 'ok', d: 20000 };
const json = (res, o) => { const b = JSON.stringify(o); res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };
const prog = p => ({ id: p.id, eventId: p.eid, serviceId: p.sid, networkId: NID, startAt: S, duration: p.d, isFree: true, name: p.name, description: 'd', genres: [{ lv1: 1, lv2: 0, un1: 15, un2: 15 }], video: { type: 'mpeg2', resolution: '1080i', streamContent: 1, componentType: 179 }, audios: [] });
const feed = (res, until) => { let cc = 0; const iv = setInterval(() => { if (Date.now() > until) { clearInterval(iv); res.end(); return res.removeAllListeners(); } /* as Mirakurun does */ const b = Buffer.alloc(188 * 20, 0xff); for (let i = 0; i < 20; i++) { b[i * 188] = 0x47; b[i * 188 + 1] = 1; b[i * 188 + 2] = 0; b[i * 188 + 3] = 0x10 | (cc++ & 15); } res.write(b); }, 50); res.on('close', () => clearInterval(iv)); };
// what the server notices about EPGStation's requests: updates of all programmes at the same time (#751), streams asked for on a used connection (#744)
const SEEN = { updating: 0, updatingMax: 0, updates: 0, reused: 0 }; let slowUpdate = false;
http.createServer(async (req, res) => {
  const used = req.socket.used; req.socket.used = true;
  const u = req.url.split('?')[0].replace(/\/$/, ''); let m;
  if (u === '/api/docs') return json(res, JSON.parse(fs.readFileSync(__dirname + '/mirakurun-docs.json')));
  if (u === '/api/tuners') return json(res, SIDS.map((_, i) => ({ index: i, name: 't' + i, types: ['GR'], command: null, pid: null, users: [], isAvailable: true, isRemote: false, isFree: true, isUsing: false, isFault: false })));
  if (u === '/api/services') return json(res, SIDS.map((s, i) => ({ id: NID * 1e5 + s, serviceId: s, networkId: NID, name: 'S' + s, type: 1, hasLogoData: false, channel: { type: 'GR', channel: String(13 + i) } })));
  if (u === '/api/programs') {
    SEEN.updates++; SEEN.updatingMax = Math.max(SEEN.updatingMax, ++SEEN.updating);
    if (slowUpdate) { slowUpdate = false; await wait(24000); } // longer than two rounds of the 10 s check in EPGUpdater
    SEEN.updating--; return json(res, P.map(prog));
  }
  if (u === '/api/events/stream') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); return void res.write('[\n'); }
  if ((m = u.match(/^\/api\/programs\/(\d+)$/))) return json(res, prog(P.find(p => p.id === +m[1])));
  m = u.match(/^\/api\/(programs|services)\/(\d+)\/stream$/);
  if (!m) return json(res, {});
  const p = m[1] === 'programs' ? P.find(x => x.id === +m[2]) : TIMED; const n = ++p.n; p.at.push(sec(Date.now())); if (used) SEEN.reused++;
  for (;;) { const a = p.f(n, Date.now() - S); if (res.destroyed || req.destroyed || req.socket.destroyed) return;
    if (a === 'drop') return req.socket.destroy();
    if (a === '503') { res.writeHead(503, 'Tuner Resource Unavailable'); return res.end(); }
    if (a === 'ok') { res.writeHead(200, { 'Content-Type': 'video/MP2T' }); return feed(res, p === TIMED ? S + 9e5 : Math.max(S, Date.now() - 1) + (p.name.includes('late') ? 25000 : p.d - Math.max(0, Date.now() - S))); }
    await wait(100); }
}).listen(40772);
const api = (method, path, body) => new Promise((ok, ng) => { const r = http.request({ port: 8888, method, path: '/api' + path, headers: { 'Content-Type': 'application/json' } }, res => { let s = ''; res.on('data', d => s += d).on('end', () => { try { ok(JSON.parse(s)); } catch (e) { ok(s); } }); }); r.on('error', ng); r.end(body && JSON.stringify(body)); });
let app; const start = () => { app = cp.spawn('node', ['dist/index.js'], { cwd: '/app', stdio: ['ignore', fs.openSync('/app/logs/out.txt', 'a'), fs.openSync('/app/logs/out.txt', 'a')], detached: true }); };
const ready = async () => { for (let i = 0; i < 150; i++) { try { const r = await api('GET', '/reserves?isHalfWidth=true'); if (r && 'total' in r) return; } catch (e) { } await wait(200); } throw new Error('EPGStation did not start: ' + fs.readFileSync('/app/logs/out.txt', 'utf8').slice(-1500)); };
(async () => {
  const part = f => new Promise(r => cp.spawn('node', [__dirname + '/' + f], { cwd: '/app', stdio: 'inherit' }).on('exit', r)), clock = part('clock.js'), hang = part('hang.js');
  start(); await ready();
  const ids = {}; for (const p of P) for (let i = 0; i < 60 && !(ids[p.name] > 0); i++) { const r = await api('POST', '/reserves', { programId: p.id, allowEndLack: true }); ids[p.name] = r.reserveId; if (!(r.reserveId > 0)) { ids.err = JSON.stringify(r).slice(0, 200); await wait(300); } }
  const t = await api('POST', '/reserves', { allowEndLack: true, timeSpecifiedOption: { name: TIMED.name, channelId: NID * 1e5 + TIMED.sid, startAt: S, endAt: S + TIMED.d } });
  console.log('reserved', JSON.stringify(ids), 'timed', JSON.stringify(t), 'at', sec(Date.now()));
  await wait(1500); process.kill(-app.pid, 'SIGKILL'); await wait(1500); slowUpdate = true; start(); await ready(); console.log('restarted at', sec(Date.now()));
  await wait(S + 12000 - Date.now()); await api('DELETE', '/reserves/' + ids['never answers, deleted']); console.log('deleted one at', sec(Date.now()));
  await wait(S + 80000 - Date.now());
  const rec = (await api('GET', '/recorded?isHalfWidth=true&limit=50')).records, left = (await api('GET', '/reserves?isHalfWidth=true&limit=50')).reserves;
  // endStatus 1: finished, 2: failed / failReason 1: tuner shortage, 2: other
  const EXPECT = {
    'normal': (p, r) => p.n === 1 && r.endStatus === 1,
    'hangs once': (p, r) => p.n === 2 && r.endStatus === 1,
    // more than 4 requests: it goes on where the retries used to end
    'starts 35 s late': (p, r) => p.n > 4 && r.endStatus === 1,
    'no tuner': (p, r) => p.n === 4 && r.endStatus === 2 && r.failReason === 1,
    'never answers': (p, r) => p.n >= 4 && p.n <= 5 && r.endStatus === 2 && r.failReason === 2,
    'never answers, deleted': (p, r) => p.n <= 3 && r === undefined,
    'refused twice': (p, r) => p.n === 3 && r.endStatus === 1,
    'time-specified': (p, r) => p.n === 1 && r.endStatus === 1,
  };
  let failed = 0;
  const extra = { 'begins by the clock': (await clock) === 0, 'updates go on without an answer': (await hang) === 0, 'one update of all programmes at a time': SEEN.updates >= 2 && SEEN.updatingMax === 1, 'no stream on a used connection': SEEN.reused === 0 };
  console.log('seen', JSON.stringify(SEEN)); for (const k in extra) { if (!extra[k]) failed++; console.log(extra[k] ? 'ok  ' : 'FAIL', k); }
  for (const p of [...P, TIMED]) {
    // a time-specified recording takes its name from the programme data, which this service does not have
    const r = rec.find(x => x.channelId === NID * 1e5 + p.sid);
    const size = r && r.videoFiles && r.videoFiles[0] ? r.videoFiles[0].size : 0, d = r && r.dropLogFile;
    const ok = EXPECT[p.name](p, r) && !left.some(x => x.channelId === NID * 1e5 + p.sid) && (!r || r.endStatus !== 1 || (size > 1e6 && d && d.errorCnt + d.dropCnt + d.scramblingCnt === 0));
    if (!ok) ++failed;
    console.log(ok ? 'ok  ' : 'FAIL', p.name.padEnd(24), `requests at ${p.at.join(' ')} s |`, r ? `status ${r.endStatus} reason ${r.failReason} size ${size} drop ${d ? [d.errorCnt, d.dropCnt, d.scramblingCnt].join('/') : '-'}` : 'not recorded');
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.kill(-app.pid, 'SIGKILL'); process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAILED', e.message); process.exit(1); });
