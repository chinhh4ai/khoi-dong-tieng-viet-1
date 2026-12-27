const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

let S = { teacher: false, classes: [], lessons: [] };
async function api(method, url, body) {
  let r;
  try { r = await fetch('/api' + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error('Không kết nối được máy chủ.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) S.teacher = false; throw new Error(d.error ?? 'Có lỗi xảy ra.'); }
  return d;
}
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

/* Âm thanh: tạo ngay trên trình duyệt, không cần tệp hay mạng */
let ac;
function tone(notes) {
  try {
    ac ??= new AudioContext(); if (ac.state === 'suspended') ac.resume();
    notes.forEach(([f, at, len]) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len); });
  } catch {}
}
const ding = () => tone([[660, 0, .18], [880, .12, .35]]), buzz = () => tone([[220, 0, .25]]), cheer = () => tone([[523, 0, .2], [659, .14, .2], [784, .28, .2], [1047, .42, .5]]);
const viVoice = () => window.speechSynthesis?.getVoices().find((v) => /^vi/i.test(v.lang));
function speak(t) { const v = viVoice(); if (!v) return false; const u = new SpeechSynthesisUtterance(t); u.voice = v; u.lang = v.lang; u.rate = .8; speechSynthesis.cancel(); speechSynthesis.speak(u); return true; }
const readable = (q) => q.prompt.replace(/…/g, ', chấm chấm,').replace(/\+/g, ', ');
function rain() { for (let i = 0; i < 16; i++) { const s = document.createElement('span'); s.className = 'fly'; s.textContent = ['🌸', '🌼', '⭐', '🎉'][i % 4]; s.style.left = Math.random() * 96 + 'vw'; s.style.animationDelay = Math.random() * .8 + 's'; s.setAttribute('aria-hidden', 'true'); document.body.append(s); setTimeout(() => s.remove(), 3200); } }

/* Mỗi màn hình đăng kí phần dọn dẹp (đồng hồ, giọng đọc) qua onLeave */
let leave = [];
const onLeave = (fn) => leave.push(fn);
const clear = () => { leave.forEach((f) => f()); leave = []; window.speechSynthesis?.cancel(); };
function countdown(sec, tick, done) { let left = sec; tick(left); const t = setInterval(() => { left--; tick(left); if (left <= 0) { clearInterval(t); done(); } }, 1000); const stop = () => clearInterval(t); onLeave(stop); return stop; }

const GAMES = {
  'thu-tai': { e: '🙋', name: 'Thử tài hiểu biết', d: 'Cả lớp giơ thẻ A, B, C, D trả lời câu hỏi.', ok: (n, r, qs) => qs > 0 },
  'manh-ghep': { e: '🧩', name: 'Mảnh ghép bí ẩn', d: 'Trả lời đúng để mở tranh của bài mới.', ok: (n, r, qs) => qs >= 4 },
  'tho': { e: '🐰', name: 'Giúp Thỏ hái cà rốt', d: 'Mỗi câu đúng, Thỏ tiến thêm một bước.', ok: (n, r, qs) => qs > 0 },
  'nhanh-tay': { e: '⚡', name: 'Nhanh tay, nhanh mắt', d: 'Hai đội thi khoanh vần, tiếng cô đọc.', ok: (n, r) => r.words.length >= 6 },
  'khan': { e: '📝', name: 'Khăn trải bàn', d: 'Bốn góc cùng tìm tiếng có vần cho trước.', ok: (n, r) => r.rimes.length > 0 },
  'tinh-huong': { e: '🎭', name: 'Em sẽ làm gì?', d: 'Các đội tưởng tượng và diễn tình huống.', ok: (n) => !!n.situation },
};
const lesson = (id) => S.lessons.find((l) => l.id === +id);
const classId = () => { const c = store.get('class', 0); return S.classes.some((x) => x.id === c) ? c : S.classes[0].id; };
const classSelect = () => `<label>Lớp <select id="cls">${S.classes.map((c) => `<option value="${c.id}" ${c.id === classId() ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
let questionsOf = {};
const loadQs = async (id) => questionsOf[id] = await api('GET', `/lessons/${id}/questions`);
let custom = null; // tranh riêng của cô, chỉ nằm trên máy đang mở

/* ---------- Trang chủ: chuẩn bị khởi động ---------- */
async function home() {
  const c = store.get('setup', {});
  let n = lesson(c.lesson) ?? S.lessons[0];
  const reviewOf = (l) => lesson(l.review_id) ?? l;
  let r = lesson(c.review) ?? reviewOf(n), game = c.game;
  const draw = async () => {
    const qs = await loadQs(r.id);
    const lv = c.level ?? 0, count = qs.filter((q) => !lv || q.level === lv).length;
    const avail = Object.keys(GAMES).filter((k) => GAMES[k].ok(n, r, count));
    if (!avail.includes(game)) game = n.situation && avail.includes('tinh-huong') ? 'tinh-huong' : avail[0];
    const opt = (l, sel) => `<option value="${l.id}" ${l.id === sel ? 'selected' : ''}>${esc(l.title)}</option>`;
    app.innerHTML = `<div class="home"><div>
      <div class="intro"><h1>Khởi động rồi vào bài thôi!</h1><p>Vài phút vận động và chơi mà ôn, ngay trước khi bắt đầu bài mới.</p></div>
      <div class="paper">
        <label class="f">Bài mới hôm nay<select id="n">${S.lessons.map((l) => opt(l, n.id)).join('')}</select></label>
        <label class="f">Trò chơi ôn lại bài<select id="r">${S.lessons.map((l) => opt(l, r.id)).join('')}</select></label>
        <label class="f">Mức câu hỏi<select id="lv">${['Cả ba mức, từ dễ đến khó', 'Mức 1: nhận biết', 'Mức 2: thông hiểu', 'Mức 3: vận dụng'].map((t, i) => `<option value="${i}" ${i === lv ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="row"><input type="checkbox" id="mv" ${c.move === false ? '' : 'checked'}> Vận động 40 giây trước khi chơi</label>
      </div></div>
      <form class="paper" id="go"><fieldset class="games"><legend><h2>Chọn trò chơi</h2></legend>
        ${avail.map((k) => `<label class="game"><input type="radio" name="g" value="${k}" ${k === game ? 'checked' : ''}><span class="e" aria-hidden="true">${GAMES[k].e}</span><span><b>${GAMES[k].name}</b><span class="d">${GAMES[k].d}</span></span></label>`).join('')}
        ${avail.length ? '' : '<p>Bài này chưa có câu hỏi ở mức đã chọn. Hãy đổi mức hoặc thêm câu hỏi trong Góc cô giáo.</p>'}
      </fieldset><button class="btn big" ${avail.length ? '' : 'disabled'}>Bắt đầu khởi động</button></form></div>`;
    const save = () => store.set('setup', Object.assign(c, { lesson: n.id, review: r.id, game }));
    $('#n').onchange = (e) => { n = lesson(e.target.value); r = reviewOf(n); game = null; save(); draw().then(() => $('#n').focus()); };
    $('#r').onchange = (e) => { r = lesson(e.target.value); save(); draw().then(() => $('#r').focus()); };
    $('#lv').onchange = (e) => { c.level = +e.target.value; save(); draw().then(() => $('#lv').focus()); };
    $('#mv').onchange = (e) => { c.move = e.target.checked; save(); };
    $$('[name=g]').forEach((x) => x.onchange = () => { game = x.value; save(); });
    $('#go').onsubmit = (e) => { e.preventDefault(); save(); tone([[523, 0, .1]]); location.hash = '#/khoi-dong'; };
  };
  await draw();
}

/* ---------- Buổi khởi động: vận động → trò chơi → vào bài ---------- */
async function warmup() {
  const c = store.get('setup', {}), n = lesson(c.lesson), r = lesson(c.review);
  if (!n || !r || !GAMES[c.game]) { location.hash = '#/'; return; }
  const qs = (await loadQs(r.id)).filter((q) => !c.level || q.level === c.level);
  const t0 = Date.now(), clock = setInterval(() => { const el = $('#clk'); if (el) el.textContent = mmss(Math.floor((Date.now() - t0) / 1000)); }, 1000);
  const names = ['Vận động', 'Trò chơi', 'Vào bài mới'];
  const frame = (i, html, next, label) => {
    clear();
    app.innerHTML = `<div class="stagebar"><ol class="steps">${names.map((x, k) => `<li ${k === i ? 'aria-current="step"' : ''}>${x}</li>`).join('')}</ol>
      <div class="row"><span>Đã khởi động <b class="clock" id="clk">${mmss(Math.floor((Date.now() - t0) / 1000))}</b></span>${next ? `<button class="btn alt" id="skip">${label}</button>` : ''}</div></div><div id="st">${html}</div>`;
    if (next) $('#skip').onclick = next;
    return $('#st');
  };
  const lead = () => {
    const el = frame(2, `<div class="paper stage"><div class="lead"><div class="scene">${custom ? `<img src="${custom}" alt="">` : esc(n.scene || '📖')}</div></div>
      <p class="q">${esc(n.lead || 'Chúng ta cùng vào bài mới nhé!')}</p>
      <div class="row"><button class="btn big" id="open">Vào bài mới</button><button class="btn alt" id="say">Đọc câu dẫn</button></div></div>${gift()}`);
    bindGift(el); $('#say').onclick = () => speak(n.lead) || toast('Máy chưa có giọng đọc tiếng Việt, cô đọc giúp nhé.');
    $('#open').onclick = () => { clearInterval(clock); cheer(); rain(); clear(); app.innerHTML = `<div class="paper oli stage"><p class="q">${esc(n.book ? `Tiếng Việt 1, ${n.book}` : 'Tiếng Việt 1')}</p><h1 class="big" style="font-size:clamp(44px,8vw,110px)">${esc(n.title)}</h1><div class="row"><a class="btn alt" href="#/">Khởi động khác</a><a class="btn alt" href="#/cam-xuc">Hỏi cảm xúc cuối tiết</a></div></div>`; };
  };
  const play = () => { const el = frame(1, '', lead, 'Sang phần vào bài'); PLAY[c.game](el, { n, r, qs, game: c.game, done: lead }); };
  const move = () => {
    const cues = shuffle([['👏', 'Vỗ tay ba cái!'], ['🙌', 'Giơ hai tay thật cao!'], ['🦶', 'Dậm chân tại chỗ!'], ['💃', 'Xoay một vòng!'], ['🐰', 'Nhảy như chú thỏ!'], ['🐘', 'Đi như chú voi!']]).slice(0, 5);
    cues.push(['🌬️', 'Hít vào thật sâu…'], ['😌', 'Thở ra nhẹ nhàng…'], ['🪑', 'Ngồi xuống, mắt nhìn cô!']);
    const el = frame(0, '<div class="paper stage"><div class="huge" id="ce"></div><h1 class="big" id="ct"></h1></div>', play, 'Vào trò chơi');
    let i = -1; const step = () => { i++; if (i >= cues.length) return play(); $('#ce', el).textContent = cues[i][0]; $('#ct', el).textContent = cues[i][1]; tone([[523 + (i % 3) * 80, 0, .15]]); speak(cues[i][1]); };
    step(); const t = setInterval(step, 4500); onLeave(() => clearInterval(t));
  };
  leaveRoute = () => clearInterval(clock);
  c.move === false ? play() : move();
}

/* Tặng hoa ngay sau trò chơi */
const gift = () => S.teacher ? `<div class="row" style="margin-top:18px;justify-content:center" id="gift"><b>Tặng hoa cho</b>${classSelect()}<span class="row" id="gt"></span></div>` : '';
function bindGift(el) {
  const g = $('#gift', el); if (!g) return;
  const teams = () => { const c = S.classes.find((x) => x.id === +$('#cls', g).value); store.set('class', c.id); $('#gt', g).innerHTML = Array.from({ length: c.teams }, (_, i) => `<button class="btn alt" data-t="${i + 1}">Tổ ${i + 1}</button>`).join('');
    $$('[data-t]', g).forEach((b) => b.onclick = guard(async () => { await api('POST', `/classes/${c.id}/flowers`, { team: +b.dataset.t, delta: 1, reason: 'Trò chơi khởi động' }); ding(); toast(`Đã tặng 1 bông hoa cho tổ ${b.dataset.t}.`); })); };
  $('#cls', g).onchange = teams; teams();
}

/* ---------- Các trò chơi ---------- */
function quiz(el, { n, qs, game, done }) {
  const max = game === 'manh-ghep' ? 4 : 5;
  // chọn ngẫu nhiên rồi xếp từ dễ đến khó, chia đều ba mức
  const byLv = [1, 2, 3].map((l) => shuffle(qs.filter((q) => q.level === l))), pick = [];
  while (pick.length < Math.min(max, qs.length)) for (const g of byLv) if (g.length && pick.length < max) pick.push(g.pop());
  pick.sort((a, b) => a.level - b.level);
  let i = 0;
  const progress = () => game === 'tho' ? `<div class="track" aria-hidden="true"><span style="left:${i / pick.length * 88}%">🐰</span><span style="right:0">🥕</span></div>`
    : game === 'manh-ghep' ? `<div class="puzzle" aria-label="Đã mở ${i} trên 4 mảnh ghép"><div class="scene">${custom ? `<img src="${custom}" alt="">` : esc(n.scene || '📖')}</div><div class="pieces">${[0, 1, 2, 3].map((k) => `<b class="${k < i ? 'off' : ''}">${k + 1}</b>`).join('')}</div></div>`
      : `<div class="dots" aria-label="Đã xong ${i} trên ${pick.length} câu">${pick.map((_, k) => `<span class="${k < i ? 'on' : ''}">🌻</span>`).join('')}</div>`;
  const show = () => {
    if (i >= pick.length) {
      cheer(); rain();
      el.innerHTML = `<div class="paper stage">${progress()}<h1 class="big">${game === 'tho' ? 'Thỏ hái được cà rốt rồi!' : game === 'manh-ghep' ? esc(n.caption || 'Bức tranh hiện ra rồi!') : 'Cả lớp giỏi quá!'}</h1><button class="btn big" id="nx">Vào bài mới</button></div>`;
      $('#nx', el).onclick = done; $('#nx', el).focus(); return;
    }
    const q = pick[i], order = shuffle(q.options.map((t, k) => ({ t, ok: k === q.answer })));
    el.innerHTML = `<div class="paper stage"><div class="${game === 'manh-ghep' ? 'with-puzzle' : 'stage'}" ${game === 'manh-ghep' ? '' : 'style="min-height:0;width:100%"'}>${progress()}<div class="ask stage" style="min-height:0">${q.picture ? `<div class="pic">${esc(q.picture)}</div>` : ''}<p class="q">${esc(q.prompt)}</p>
      <div class="opts">${order.map((o, k) => `<button class="opt" data-k="${k}"><i>${'ABCD'[k]}</i>${esc(o.t)}</button>`).join('')}</div>
      <p class="say" role="status"></p><div class="row"><button class="btn alt" id="rd">Đọc câu hỏi</button>
      ${game === 'manh-ghep' && i === 0 ? '<label class="btn alt">Dùng tranh của cô<input type="file" accept="image/*" id="im" hidden></label>' : ''}<button class="btn" id="nx" hidden>Tiếp tục</button></div></div></div></div>`;
    $('#rd', el).onclick = () => speak(readable(q)) || toast('Máy chưa có giọng đọc tiếng Việt, cô đọc giúp nhé.');
    if ($('#im', el)) $('#im', el).onchange = (e) => { const f = e.target.files[0]; if (!f) return; if (custom) URL.revokeObjectURL(custom); custom = URL.createObjectURL(f); $('.scene', el).innerHTML = `<img src="${custom}" alt="">`; toast('Đã đặt tranh của cô dưới các mảnh ghép.'); };
    $$('.opt', el).forEach((b) => b.onclick = () => {
      if (!order[b.dataset.k].ok) { b.classList.add('no'); b.disabled = true; buzz(); $('.say', el).textContent = 'Gần đúng rồi, mình thử lại nhé!'; return; }
      b.classList.add('yes'); $$('.opt', el).forEach((x) => x.disabled = true); ding(); i++;
      $('.say', el).textContent = 'Đúng rồi, giỏi lắm!';
      const holder = $('.track,.puzzle,.dots', el);
      if (game === 'tho') $('span', holder).style.left = i / pick.length * 88 + '%'; else if (game === 'manh-ghep') $$('b', holder)[i - 1].classList.add('off'); else $$('span', holder)[i - 1].classList.add('on');
      $('#nx', el).hidden = false; $('#nx', el).onclick = show; $('#nx', el).focus();
    });
  };
  show();
}

function nhanhTay(el, { r, done }) {
  const calls = shuffle(r.words).slice(0, 10), score = [0, 0];
  let i = -1, open = false, stop = () => {};
  el.innerHTML = `<div class="row between" style="margin-bottom:16px"><div class="row"><button class="btn" id="call">Bắt đầu</button><button class="btn alt" id="peek" disabled>Giữ để cô xem từ</button></div><p class="say" role="status" style="margin:0">Mỗi đội một bảng. Nghe đọc rồi chạm thật nhanh!</p><b class="score clock" id="tm">2:00</b></div>
    <div class="boards">${['a', 'b'].map((t, k) => `<div class="paper team ${t}"><div class="row between"><h2>${k ? 'Đội Xanh' : 'Đội Đỏ'}</h2><span class="score" id="s${k}">0 🌸</span></div><div class="words">${shuffle(r.words).map((w) => `<button class="word" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div></div>`).join('')}</div>`;
  const say = (t) => $('.say', el).textContent = t, call = $('#call', el), peek = $('#peek', el), teams = $$('.team', el);
  const read = () => { if (!speak(calls[i])) say('Máy chưa có giọng đọc: cô giữ nút để xem từ rồi đọc to.'); };
  const end = () => { stop(); open = false; cheer(); rain(); const [a, b] = score; el.innerHTML = `<div class="paper stage"><h1 class="big">${a === b ? 'Hai đội bằng nhau!' : `Đội ${a > b ? 'Đỏ' : 'Xanh'} về nhất!`}</h1><p class="score">Đội Đỏ ${a} 🌸 &nbsp; Đội Xanh ${b} 🌸</p><button class="btn big" id="nx">Vào bài mới</button></div>`; $('#nx', el).onclick = done; };
  const next = () => { i++; if (i >= calls.length) return end(); open = true; peek.disabled = false; call.textContent = 'Đọc lại'; say(`Từ thứ ${i + 1} trên ${calls.length}: nghe này!`); read(); };
  call.onclick = () => { if (i < 0) { stop = countdown(120, (s) => { const t = $('#tm', el); if (t) t.textContent = mmss(s); }, end); next(); } else if (open) read(); };
  const show = () => { if (open) peek.textContent = calls[i]; }, hide = () => peek.textContent = 'Giữ để cô xem từ';
  peek.onpointerdown = show; peek.onpointerup = peek.onpointerleave = peek.onblur = hide; peek.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') show(); }; peek.onkeyup = hide;
  teams.forEach((t, k) => $$('.word', t).forEach((b) => b.onpointerdown = b.onclick = () => {
    if (!open || t.classList.contains('lock') || b.disabled) return;
    if (b.dataset.w !== calls[i]) { buzz(); t.classList.add('lock'); setTimeout(() => t.classList.remove('lock'), 1500); return; }
    open = false; score[k]++; ding(); $(`#s${k}`, el).textContent = `${score[k]} 🌸`; b.classList.add('got'); b.disabled = true;
    const other = $$('.word', teams[1 - k]).find((x) => x.dataset.w === calls[i]); other.classList.add('lost'); other.disabled = true;
    say(`${k ? 'Đội Xanh' : 'Đội Đỏ'} tìm được “${calls[i]}”!`); const w = setTimeout(next, 1700); onLeave(() => clearTimeout(w));
  }));
}

/* Bỏ dấu thanh, giữ dấu mũ và dấu móc: "bóng" → "bong", "sông" vẫn là "sông" */
export const noTone = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
export const hasRime = (text, rime) => noTone(text).split(/\s+/).some((w) => { const m = /^(?:ngh|ng|nh|ch|gh|gi|kh|ph|qu|th|tr|[bcdđghklmnpqrstvx])?(.+)$/.exec(w); return m && (m[1] === rime || w === rime); });
function khan(el, { r, done }) {
  let rime = r.rimes[0]; const words = [[], [], [], []];
  const seen = () => words.flat().map((w) => w.t.toLowerCase());
  el.innerHTML = `<div class="paper"><div class="row between" style="margin-bottom:14px"><label>Vần ở giữa khăn <select id="rm">${r.rimes.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label><p class="say" role="status">Các nhóm viết ra giấy, cô ghi lên khăn chung.</p><div class="row"><b class="score clock" id="tm">2:00</b><button class="btn" id="st1">Bấm giờ</button><button class="btn alt" id="fin">Tổng kết</button></div></div>
    <div class="cloth">${[1, 2, 3, 4].map((k) => `<form class="corner" data-c="${k - 1}"><label><b>Góc ${k}</b> <input aria-label="Tiếng của góc ${k}" maxlength="30" autocomplete="off" placeholder="gõ rồi Enter"></label><div class="chips"></div></form>`).join('')}<div class="mid" id="mid">${esc(rime)}</div></div></div>`;
  const draw = (k) => { $('.chips', $$('.corner', el)[k]).innerHTML = words[k].map((w, i) => `<button type="button" class="chip ${w.ok ? '' : 'bad'}" data-i="${i}" title="Chạm để xoá">${esc(w.t)}</button>`).join(''); $$('.chip', $$('.corner', el)[k]).forEach((b) => b.onclick = () => { words[k].splice(b.dataset.i, 1); draw(k); }); };
  $('#rm', el).onchange = (e) => { rime = e.target.value; $('#mid', el).textContent = rime; words.forEach((w, k) => { w.length = 0; draw(k); }); };
  $$('.corner', el).forEach((f, k) => f.onsubmit = (e) => { e.preventDefault(); const inp = $('input', f), t = inp.value.normalize('NFC').trim(); if (!t) return; if (seen().includes(t.toLowerCase())) { toast(`“${t}” đã có trên khăn rồi.`); return; } const ok = hasRime(t, rime); words[k].push({ t, ok }); ok ? ding() : buzz(); $('.say', el).textContent = ok ? `“${t}” có vần ${rime}.` : `“${t}” chưa có vần ${rime}.`; inp.value = ''; draw(k); });
  let on = false; $('#st1', el).onclick = (e) => { if (on) return; on = true; e.target.disabled = true; countdown(120, (s) => { const t = $('#tm', el); if (t) t.textContent = mmss(s); }, () => { cheer(); if ($('.say', el)) $('.say', el).textContent = 'Hết giờ! Cùng đếm xem mỗi góc có bao nhiêu tiếng nhé.'; }); };
  $('#fin', el).onclick = () => { const s = words.map((w) => w.filter((x) => x.ok).length), total = s.reduce((a, b) => a + b, 0); cheer(); rain(); el.innerHTML = `<div class="paper stage"><h1 class="big">Cả lớp tìm được ${total} tiếng có vần ${esc(rime)}!</h1><p class="score">${s.map((x, i) => `Góc ${i + 1}: ${x}`).join(' &nbsp; ')}</p><button class="btn big" id="nx">Vào bài mới</button></div>`; $('#nx', el).onclick = done; };
}

function tinhHuong(el, { n, done }) {
  el.innerHTML = `<div class="paper stage"><div class="pic">${esc(n.scene)}</div><p class="q">${esc(n.situation)}</p><p class="say" role="status">Các đội bàn nhau rồi lên diễn. Ý kiến nào cũng đáng quý!</p>
    <div class="row"><b class="score clock" id="tm">1:00</b><button class="btn" id="go1">Bắt đầu bàn nhau</button><button class="btn alt" id="rd">Đọc tình huống</button><button class="btn alt" id="nx">Vào bài mới</button></div></div>`;
  $('#go1', el).onclick = (e) => { e.target.disabled = true; countdown(60, (s) => { const t = $('#tm', el); if (t) t.textContent = mmss(s); }, () => { cheer(); $('.say', el).textContent = 'Hết giờ bàn! Mời đội xung phong lên diễn.'; }); };
  $('#rd', el).onclick = () => speak(n.situation) || toast('Máy chưa có giọng đọc tiếng Việt, cô đọc giúp nhé.'); $('#nx', el).onclick = done;
}
const PLAY = { 'thu-tai': quiz, 'manh-ghep': quiz, tho: quiz, 'nhanh-tay': nhanhTay, khan, 'tinh-huong': tinhHuong };

/* ---------- Bảng hoa ---------- */
async function flowers() {
  const id = classId(), d = await api('GET', `/classes/${id}/flowers`), top = Math.max(...d.teams.map((t) => t.total));
  const day = (s) => s.split('-').reverse().slice(0, 2).join('/');
  app.innerHTML = `<div class="stagebar"><h1>Bảng hoa tuần này</h1><div class="row">${classSelect()}<span>Từ thứ Hai, ${day(d.from)}</span></div></div>
    <div class="flowers">${d.teams.map((t) => `<section><h2>Tổ ${t.team}${t.total === top && top > 0 ? ' 🏆' : ''}</h2><div class="felt" role="img" aria-label="${t.total} bông hoa">${'<img src="/icon.svg" alt="">'.repeat(Math.max(0, Math.min(t.total, 30)))}</div><p class="score">${t.total} hoa</p>${S.teacher ? `<div class="row" style="justify-content:center"><button class="btn" data-t="${t.team}" data-d="1">Tặng hoa</button><button class="btn alt" data-t="${t.team}" data-d="-1" aria-label="Bớt 1 hoa của tổ ${t.team}">Bớt</button></div>` : ''}</section>`).join('')}</div>
    ${S.teacher ? `<div class="paper" style="margin-top:28px"><h2>Vừa ghi</h2>${d.log.length ? `<div class="tw"><table>${d.log.map((l) => `<tr><td>${day(l.day)}</td><td>Tổ ${l.team}</td><td>${l.delta > 0 ? 'Thêm' : 'Bớt'} 1 hoa</td><td>${esc(l.reason)}</td><td><button class="link" data-u="${l.id}">Hoàn tác</button></td></tr>`).join('')}</table></div>` : '<p>Tuần này chưa có bông hoa nào. Hãy tặng bông đầu tiên!</p>'}</div>` : '<p style="margin-top:24px">Cô <a href="#/co-giao" style="color:inherit">đăng nhập</a> để tặng hoa cho các tổ.</p>'}`;
  $('#cls').onchange = (e) => { store.set('class', +e.target.value); route(); };
  $$('[data-d]').forEach((b) => b.onclick = guard(async () => { await api('POST', `/classes/${id}/flowers`, { team: +b.dataset.t, delta: +b.dataset.d, reason: 'Hoạt động trên lớp' }); b.dataset.d > 0 ? ding() : 0; await flowers(); }));
  $$('[data-u]').forEach((b) => b.onclick = guard(async () => { await api('DELETE', `/flowers/${b.dataset.u}`); await flowers(); }));
}

/* ---------- Cảm xúc ---------- */
const MOODS = [['☹️', 'Không vui'], ['😐', 'Bình thường'], ['🙂', 'Vui'], ['😄', 'Rất vui']];
async function mood() {
  if (!S.teacher) return login('Cô đăng nhập để mở phần hỏi cảm xúc cho cả lớp.');
  const sel = lesson(store.get('setup', {}).lesson) ?? S.lessons[0]; let last = null, count = 0;
  app.innerHTML = `<div class="stagebar"><h1>Hôm nay em học có vui không?</h1><div class="row">${classSelect()}<label>Bài <select id="ls" style="max-width:260px">${S.lessons.map((l) => `<option value="${l.id}" ${l.id === sel.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></label></div></div>
    <div class="paper stage"><div class="moods">${MOODS.map((m, i) => `<button class="mood" data-m="${i + 1}"><span aria-hidden="true">${m[0]}</span>${m[1]}</button>`).join('')}</div><p class="say" role="status">Mỗi bạn chạm một lần. Không cần ghi tên.</p><button class="btn alt" id="un" disabled>Xoá lượt vừa chạm</button></div>`;
  const say = (t) => $('.say').textContent = t, bs = $$('.mood');
  const reset = () => { count = 0; last = null; $('#un').disabled = true; say('Mỗi bạn chạm một lần. Không cần ghi tên.'); };
  $('#cls').onchange = (e) => { store.set('class', +e.target.value); reset(); }; $('#ls').onchange = reset;
  bs.forEach((b) => b.onclick = guard(async () => {
    bs.forEach((x) => x.disabled = true);
    try { last = (await api('POST', '/feedback', { class_id: +$('#cls').value, lesson_id: +$('#ls').value, mood: +b.dataset.m })).id; count++; ding(); $('#un').disabled = false; say(`Cảm ơn em! Đã có ${count} bạn trả lời.`); }
    finally { setTimeout(() => bs.forEach((x) => x.disabled = false), 700); }
  }));
  $('#un').onclick = guard(async () => { if (!last) return; await api('DELETE', `/feedback/${last}`); last = null; count--; $('#un').disabled = true; say(`Đã xoá. Còn ${count} lượt trả lời.`); });
}

/* ---------- Góc cô giáo ---------- */
function login(msg = 'Nhập mã giáo viên để soạn câu hỏi, tặng hoa và xem báo cáo.') {
  app.innerHTML = `<form class="paper" style="max-width:460px;margin:5vh auto"><h1 style="font-size:36px">Góc cô giáo</h1><p>${msg}</p><label class="f">Mã giáo viên<input type="password" id="pin" autocomplete="current-password" required></label><p class="err" role="alert"></p><button class="btn">Đăng nhập</button></form>`;
  $('form', app).onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/login', { pin: $('#pin').value }); await boot(); route(); } catch (x) { $('.err', app).textContent = x.message; $('#pin').select(); } };
}
let tab = 'q';
async function teacher() {
  if (!S.teacher) return login();
  const T = { q: 'Câu hỏi', l: 'Bài học', c: 'Lớp học', b: 'Báo cáo' };
  app.innerHTML = `<div class="stagebar"><h1>Góc cô giáo</h1><button class="btn alt" id="out">Đăng xuất</button></div><div class="paper"><div class="tabs" role="tablist">${Object.entries(T).map(([k, v]) => `<button role="tab" aria-selected="${k === tab}" data-k="${k}">${v}</button>`).join('')}</div><div id="tb"></div></div>`;
  $('#out').onclick = guard(async () => { await api('POST', '/logout', {}); await boot(); route(); });
  $$('[data-k]').forEach((b) => b.onclick = () => { tab = b.dataset.k; route(); });
  await ({ q: tabQ, l: tabL, c: tabC, b: tabB })[tab]($('#tb'));
}
function dialog(title, body, save) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form><h2>${title}</h2>${body}<p class="err" role="alert"></p><div class="row"><button class="btn">Lưu</button><button type="button" class="btn alt" data-x>Đóng</button></div></form>`;
  document.body.append(d); d.onclose = () => d.remove(); $('[data-x]', d).onclick = () => d.close();
  $('form', d).onsubmit = async (e) => { e.preventDefault(); try { await save(Object.fromEntries(new FormData(e.target)), d); d.close(); await boot(); route(); } catch (x) { $('.err', d).textContent = x.message; } };
  d.showModal();
}
const F = (label, name, val = '', extra = '', hint = '') => `<label class="f">${label} ${hint && `<small>${hint}</small>`}<input name="${name}" value="${esc(val)}" ${extra}></label>`;
async function tabQ(el) {
  const l = lesson(store.get('editLesson', 0)) ?? S.lessons[0], qs = await loadQs(l.id);
  el.innerHTML = `<div class="row between" style="margin-bottom:14px"><label>Bài <select id="el">${S.lessons.map((x) => `<option value="${x.id}" ${x.id === l.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label><button class="btn" id="add">Thêm câu hỏi</button></div>
    ${qs.length ? `<div class="tw"><table><tr><th>Mức</th><th>Câu hỏi</th><th>Đáp án đúng</th><th>Phương án khác</th><th></th></tr>${qs.map((q) => `<tr><td>${q.level}</td><td>${esc(q.prompt)} ${esc(q.picture)}</td><td><b>${esc(q.options[q.answer])}</b></td><td>${q.options.filter((_, i) => i !== q.answer).map(esc).join(', ')}</td><td style="white-space:nowrap"><button class="link" data-e="${q.id}">Sửa</button><button class="link" data-del="${q.id}">Xoá</button></td></tr>`).join('')}</table></div>` : '<p>Bài này chưa có câu hỏi. Mảnh ghép bí ẩn cần ít nhất 4 câu.</p>'}`;
  $('#el').onchange = (e) => { store.set('editLesson', +e.target.value); route(); };
  const form = (q) => dialog(q ? 'Sửa câu hỏi' : 'Thêm câu hỏi', `<label class="f">Mức<select name="level">${['nhận biết', 'thông hiểu', 'vận dụng'].map((t, i) => `<option value="${i + 1}" ${q?.level === i + 1 ? 'selected' : ''}>${i + 1}: ${t}</option>`).join('')}</select></label>${F('Câu hỏi', 'prompt', q?.prompt, 'required maxlength="200"')}${F('Hình', 'picture', q?.picture, 'maxlength="20"', '(biểu tượng cảm xúc, có thể bỏ trống)')}${F('Đáp án đúng', 'o0', q?.options[q.answer], 'required maxlength="40"')}${[1, 2, 3].map((k) => F(`Phương án khác ${k}`, `o${k}`, q?.options.filter((_, i) => i !== q.answer)[k - 1], (k === 1 ? 'required ' : '') + 'maxlength="40"')).join('')}`,
    (v) => api(q ? 'PUT' : 'POST', q ? `/questions/${q.id}` : `/lessons/${l.id}/questions`, { level: +v.level, prompt: v.prompt, picture: v.picture, options: [v.o0, v.o1, v.o2, v.o3].filter((x) => x.trim()), answer: 0 }));
  $('#add').onclick = () => form();
  $$('[data-e]').forEach((b) => b.onclick = () => form(qs.find((q) => q.id === +b.dataset.e)));
  $$('[data-del]').forEach((b) => b.onclick = guard(async () => { if (!confirm('Xoá câu hỏi này?')) return; await api('DELETE', `/questions/${b.dataset.del}`); route(); }));
}
async function tabL(el) {
  el.innerHTML = `<div class="row between" style="margin-bottom:14px"><p style="margin:0">Mỗi bài có tranh và câu dẫn để kết thúc phần khởi động.</p><button class="btn" id="add">Thêm bài</button></div><div class="tw"><table><tr><th>Bài</th><th>Vần</th><th>Câu dẫn vào bài</th><th></th></tr>${S.lessons.map((l) => `<tr><td><b>${esc(l.title)}</b><br>${esc(l.scene)}</td><td>${esc(l.rimes.join(', '))}</td><td>${esc(l.lead)}</td><td><button class="link" data-e="${l.id}">Sửa</button></td></tr>`).join('')}</table></div>`;
  const split = (s) => s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  const form = (l) => dialog(l ? 'Sửa bài học' : 'Thêm bài học', `${F('Tên bài', 'title', l?.title, 'required maxlength="80"')}${F('Tập', 'book', l?.book ?? 'Tập 1', 'maxlength="20"')}${F('Các vần', 'rimes', l?.rimes.join(', '), '', '(cách nhau bằng dấu phẩy, dùng cho Khăn trải bàn)')}${F('Các vần, tiếng để tìm', 'words', l?.words.join(', '), '', '(ít nhất 6, dùng cho Nhanh tay, nhanh mắt)')}${F('Tranh', 'scene', l?.scene, 'maxlength="40"', '(vài biểu tượng cảm xúc)')}${F('Lời tranh', 'caption', l?.caption, 'maxlength="80"')}${F('Câu dẫn vào bài', 'lead', l?.lead, 'maxlength="200"')}${F('Tình huống', 'situation', l?.situation, 'maxlength="300"', '(dùng cho Em sẽ làm gì?)')}<label class="f">Thường ôn lại bài<select name="review_id"><option value="">Chính bài này</option>${S.lessons.filter((x) => x.id !== l?.id).map((x) => `<option value="${x.id}" ${x.id === l?.review_id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>`,
    (v) => api(l ? 'PUT' : 'POST', l ? `/lessons/${l.id}` : '/lessons', { ...v, rimes: split(v.rimes), words: split(v.words), review_id: v.review_id ? +v.review_id : null }));
  $('#add').onclick = () => form(); $$('[data-e]').forEach((b) => b.onclick = () => form(lesson(b.dataset.e)));
}
async function tabC(el) {
  el.innerHTML = `<div class="row between" style="margin-bottom:14px"><p style="margin:0">Chỉ lưu tên lớp, sĩ số và số tổ. Không lưu tên học sinh.</p><button class="btn" id="add">Thêm lớp</button></div><div class="tw"><table><tr><th>Lớp</th><th>Sĩ số</th><th>Số tổ</th><th></th></tr>${S.classes.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${c.size}</td><td>${c.teams}</td><td><button class="link" data-e="${c.id}">Sửa</button></td></tr>`).join('')}</table></div>`;
  const form = (c) => dialog(c ? 'Sửa lớp' : 'Thêm lớp', `${F('Tên lớp', 'name', c?.name, 'required maxlength="20"')}${F('Sĩ số', 'size', c?.size ?? 34, 'type="number" min="1" max="60" required')}${F('Số tổ', 'teams', c?.teams ?? 3, 'type="number" min="2" max="6" required')}`, (v) => api(c ? 'PUT' : 'POST', c ? `/classes/${c.id}` : '/classes', { name: v.name, size: +v.size, teams: +v.teams }));
  $('#add').onclick = () => form(); $$('[data-e]').forEach((b) => b.onclick = () => form(S.classes.find((c) => c.id === +b.dataset.e)));
}
async function tabB(el) {
  const d = await api('GET', '/feedback');
  el.innerHTML = `<h2>Cảm xúc sau tiết học</h2><div class="key">${MOODS.map((m, i) => `<span><i class="m${i + 1}"></i>${m[1]}</span>`).join('')}</div>
    ${d.length ? `<div class="tw"><table><tr><th>Ngày</th><th>Lớp</th><th>Bài</th><th>Trả lời</th><th>Phân bố</th><th>Vui và rất vui</th></tr>${d.map((r) => `<tr><td>${r.day.split('-').reverse().join('/')}</td><td>${esc(r.class)}</td><td>${esc(r.lesson)}</td><td class="n">${r.total}/${r.size}</td><td><div class="bar">${[r.m1, r.m2, r.m3, r.m4].map((v, i) => v ? `<i class="m${i + 1}" style="flex:${v}" title="${MOODS[i][1]}: ${v}">${v}</i>` : '').join('')}</div></td><td class="n"><b>${((r.m3 + r.m4) / r.total * 100).toFixed(1).replace('.', ',')}%</b></td></tr>`).join('')}</table></div>` : '<p>Chưa có phản hồi nào. Cuối tiết học, cô mở trang Cảm xúc để các em chạm chọn.</p>'}
    <div class="row" style="margin-top:18px"><a class="btn alt" href="/api/export/phan-hoi.csv" download="phan-hoi.csv">Tải phản hồi (Excel)</a><a class="btn alt" href="/api/export/bang-hoa.csv" download="bang-hoa.csv">Tải bảng hoa (Excel)</a></div>`;
}

/* ---------- Điều hướng ---------- */
let leaveRoute = () => {};
async function boot() { const d = await api('GET', '/bootstrap'); S = d; }
async function route() {
  clear(); leaveRoute(); leaveRoute = () => {};
  const h = location.hash || '#/';
  $$('nav a').forEach((a) => a.getAttribute('href') === (h === '#/khoi-dong' ? '#/' : h) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  try { await ({ '#/khoi-dong': warmup, '#/bang-hoa': flowers, '#/cam-xuc': mood, '#/co-giao': teacher }[h] ?? home)(); }
  catch (e) { app.innerHTML = `<div class="paper"><h2>${esc(e.message)}</h2><button class="btn" id="rt">Thử lại</button></div>`; $('#rt').onclick = start; }
}
async function start() { try { await boot(); await route(); } catch (e) { app.innerHTML = `<div class="paper"><h2>${esc(e.message)}</h2><button class="btn" id="rt">Thử lại</button></div>`; $('#rt').onclick = start; } }
window.addEventListener('hashchange', () => { route(); app.focus({ preventScroll: true }); scrollTo(0, 0); });
window.speechSynthesis?.getVoices();
start();
