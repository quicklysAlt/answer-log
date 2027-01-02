/* Bridge between a replica of a Raitlin's Challenge page and the answer log (the parent window).
   The replica runs the original page; this file only removes the server calls and connects the puzzles to the log. */
(function () {
  var $ = window.jQuery, unit = window.LOG_UNIT, B = null;
  try { B = window.parent && window.parent !== window ? window.parent.LOGBRIDGE : null; } catch (e) { B = null; }
  if (!$ || !window.mvl) return;
  var N = mvl.answerLens.length;

  /* 1) no server: no answer checks, no reload polling, no redirect at the end */
  $.ajax = function () { return $.Deferred().resolve().promise(); };
  mvl.reloadCheck = mvl.replyCheck = mvl.getModified = function () {};
  mvl.completeChallenge = function () {};
  mvl.openQuestion = function (q) { /* the "prophet" form needs the real server */
    window.location = '#question'; $('#question_overlay').show();
  };

  /* 2) remember how each puzzle looks while it is NOT solved, to be able to undo a solved state */
  var snap = {}, solved = {};
  for (var i = 0; i < N; i++) {
    snap[i] = [];
    $('.pz' + i + ', .pzr' + i + ', .pzi' + i).each(function () { snap[i].push({ el: this, cls: this.getAttribute('class'), filter: this.getAttribute('filter') }); });
  }
  function norm(v) { return String(v || '').toLowerCase().replace(/[^\da-z*]+/g, ' ').trim(); }
  function canWrite() { return !!(B && B.canWrite()); }
  function tracked(ec) { return !B || B.tracked(unit, ec); }

  /* 3) typing: the code is saved in the log (editors only) */
  mvl.validateCode = function (code, elemval, elem, ec) { if (elemval && canWrite() && tracked(ec)) B.save(unit, ec, elemval); };
  $(document).on('blur', '.mvl-input', function () {
    var ec = +String(this.id).replace('code', '');
    if (isNaN(ec) || !canWrite() || !tracked(ec) || $(this).prop('disabled')) return;
    var v = norm(this.value); if (v !== norm(B.get(unit, ec).code)) B.save(unit, ec, v);
  });

  /* 4) solved / unsolved follow the log's "verified" flag */
  function unsolve(ec) {
    solved[ec] = false;
    if (mvl.answerDone[ec]) { mvl.answerDone[ec] = 0; mvl.answersDone--; }
    $('#code' + ec).removeClass('mvl-input-standard-passed mvl-input-standard-failed').prop('disabled', false);
    try { mvl.markSolved(ec, true); } catch (e) {}
    (snap[ec] || []).forEach(function (s) {
      if (s.cls === null) s.el.removeAttribute('class'); else s.el.setAttribute('class', s.cls);
      if (s.filter === null) s.el.removeAttribute('filter'); else s.el.setAttribute('filter', s.filter);
    });
  }
  /* the page resets every input whenever a puzzle is opened or the page is ready; solved ones are put back */
  function reassert(ec) {
    if (!solved[ec]) return;
    $('#code' + ec).addClass('mvl-input-standard-passed').prop('disabled', true).val(B.get(unit, ec).code);
  }
  window.logSync = function () {
    if (!B) return;
    $('.mvl-input').prop('readonly', !canWrite());
    for (var ec = 0; ec < N; ec++) {
      var $in = $('#code' + ec); if (!$in.length || !tracked(ec)) continue;
      var st = B.get(unit, ec);
      if (!$in.is(':focus') && $in.val() !== st.code) $in.val(st.code);
      mvl.answers[ec] = st.code;
      if (st.verified && st.code && !solved[ec]) { solved[ec] = true; mvl.returnStatus(null, 200, st.code, st.code, $in, ec); }
      else if ((!st.verified || !st.code) && solved[ec]) unsolve(ec);
      else if (solved[ec]) reassert(ec);
    }
    if (mvl.openPuzzle) decorate(mvl.openPuzzle);
  };

  /* 5) tools shown with the open puzzle: verify (editors) and the solution button */
  function mkBtn(text, title, fn) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'logbtn'; b.textContent = text; b.title = title || '';
    b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); return b;
  }
  function decorate(p) {
    var box = document.querySelector('.mvl-overlay-input'); if (!box || !B || !tracked(p)) { var old = document.getElementById('logbar'); if (old) old.remove(); return; }
    var bar = document.getElementById('logbar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'logbar'; bar.addEventListener('click', function (e) { e.stopPropagation(); }); (box.closest('.mvl-overlay') || box).appendChild(bar); }
    bar.textContent = '';
    var st = B.get(unit, p), $in = $('#code' + p);
    var label = document.createElement('span'); label.className = 'loglbl'; label.textContent = st.verified ? 'Completed' : (st.code ? 'Not complete yet' : 'No code yet'); bar.appendChild(label);
    if (canWrite()) {
      if (st.flag && !st.complete) {
        bar.appendChild(mkBtn('Unmark', 'Remove the verified mark', function () { B.setVerified(unit, p, false); }));
      } else if (!st.verified && st.code) {
        bar.appendChild(mkBtn('Mark verified', 'Mark this code as done even if its length is different', function () { B.setVerified(unit, p, true); }));
      }
    }
    bar.appendChild(mkBtn('?', 'Solution of this puzzle', function () { B.openSol(unit, p); }));
  }
  var open0 = mvl.openOverlay;
  mvl.openOverlay = function (p) { var r = open0.apply(this, arguments); if (p !== undefined) setTimeout(function () { reassert(p); decorate(p); }, 0); return r; };
  var close0 = mvl.closeOverlay;
  mvl.closeOverlay = function () { var bar = document.getElementById('logbar'); if (bar) bar.remove(); return close0.apply(this, arguments); };

  var st = document.createElement('style');
  st.textContent = '#logbar{position:fixed;top:6px;right:6px;z-index:10;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;background:rgba(0,0,0,.78);border:1px solid #745F48;border-radius:6px;padding:4px 8px}' +
    '.logbtn{font:inherit;font-size:14px;font-weight:bold;color:#13100D;background:#745F48;border:1px solid #745F48;border-radius:4px;padding:3px 10px;cursor:pointer}' +
    '.logbtn:hover{background:#997D60}.loglbl{color:#745F48;font-size:14px}';
  document.head.appendChild(st);

  $(function () { if (window.logSync) window.logSync(); });
  if (B && B.ready) B.ready(unit, window);
})();
