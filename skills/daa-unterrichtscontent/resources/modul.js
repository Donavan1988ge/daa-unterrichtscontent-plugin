/*
 * IBL-Modul im DAA Design: Anwendung (Vanilla JS, ohne Bibliotheken). Inhalte in daten.js (LFDATEN).
 * Navigation, Freischaltung und Fortschritt laufen vollständig hier, nicht über SCORM-Sequencing.
 *
 * SCORM-Datenmodell:
 *   cmi.completion_status  incomplete, completed nach allen Etappen vor der Lernkontrolle und mindestens einem Testversuch
 *   cmi.success_status     unknown bis zum ersten Testversuch, danach passed (ab 70 %) oder failed
 *   cmi.score.*            bester Testversuch: raw 0 bis 100, scaled 0 bis 1
 *   cmi.progress_measure   Anteil erledigter Etappen (0 bis 1)
 *   cmi.location           aktuelle Etappe
 *   cmi.suspend_data       Zustand als JSON (Version im Feld v)
 *   cmi.interactions.n     Fragen des Abschlusstests (bis 10 Versuche)
 */
(function () {
  'use strict';

  var M = LFDATEN.MODUL;
  var ETAPPEN = LFDATEN.ETAPPEN;
  var U = LFDATEN.UEBUNGEN;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var BEWEGUNG = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ================================================================ Hilfen */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  function h(tag, props) {
    var el = document.createElement(tag);
    var kinder = Array.prototype.slice.call(arguments, 2);
    setze(el, props);
    haenge(el, kinder);
    return el;
  }
  function sv(tag, props) {
    var el = document.createElementNS(SVGNS, tag);
    var kinder = Array.prototype.slice.call(arguments, 2);
    setze(el, props);
    haenge(el, kinder);
    return el;
  }
  function setze(el, props) {
    if (!props) return;
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.setAttribute('class', v);
      else if (k === 'text') el.textContent = v;
      else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
  }
  function haenge(el, kinder) {
    kinder.forEach(function (k) {
      if (k === null || k === undefined || k === false) return;
      if (Array.isArray(k)) haenge(el, k);
      else if (typeof k === 'string' || typeof k === 'number') el.appendChild(document.createTextNode(String(k)));
      else el.appendChild(k);
    });
  }
  function leeren(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  // Zufall mit Startwert, damit gemischte Reihenfolgen beim Wiederöffnen gleich bleiben
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(text) {
    var x = 2166136261;
    for (var i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 16777619); }
    return x >>> 0;
  }
  function mische(liste, zufall) {
    var a = liste.slice();
    zufall = zufall || Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(zufall() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function bereich(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
  function zweistellig(n) { return (n < 10 ? '0' : '') + n; }
  function etappeIndex(id) { for (var i = 0; i < ETAPPEN.length; i++) if (ETAPPEN[i].id === id) return i; return -1; }
  function etappeVon(uebungId) { for (var i = 0; i < ETAPPEN.length; i++) if (ETAPPEN[i].pflicht.indexOf(uebungId) >= 0) return ETAPPEN[i]; return null; }

  function kopieren(text, knopf) {
    var alt = knopf.textContent;
    function erfolg() { knopf.textContent = 'Kopiert'; setTimeout(function () { knopf.textContent = alt; }, 2000); }
    function rueckfall() {
      var ta = h('textarea', { class: 'kopie-quelle', 'aria-hidden': 'true' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) erfolg();
      else {
        var feld = h('textarea', { class: 'feld-kopie', rows: '6', 'aria-label': 'Text zum Kopieren' });
        feld.value = text;
        knopf.parentNode.insertBefore(h('div', { class: 'feld' }, h('span', { class: 'feld-label', text: 'Bitte markieren und kopieren (Strg+C):' }), feld), knopf.nextSibling);
        feld.select();
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(erfolg, rueckfall);
      } else rueckfall();
    } catch (e) { rueckfall(); }
  }

  /* ================================================================ Zustand */
  var S = null;
  var speicherTimer = null;
  var gesetzt = {};          // zuletzt an SCORM übergebene Werte
  var gerenderteEtappen = {};
  var kopfUpdater = {};      // Übung -> Funktion, die den Kopf aktualisiert
  var abschlussUpdater = {}; // Etappe -> Funktion

  function neuerZustand() {
    return { v: 1, cur: 'e00', done: {}, ia: {}, mc: {}, t: { best: null, n: 0, lauf: null, letzte: null, hist: [] }, ihk: { a: {}, p: {}, auf: false }, u: 0, name: '', seed: Math.floor(Math.random() * 1e9) };
  }

  function ladeZustand() {
    var roh = SCORM.get('cmi.suspend_data');
    var z = null;
    if (roh) {
      try { z = JSON.parse(roh); } catch (e) { z = null; }
    }
    if (!z || z.v !== 1) z = neuerZustand();
    // fehlende Felder ergänzen
    var leer = neuerZustand();
    Object.keys(leer).forEach(function (k) { if (z[k] === undefined) z[k] = leer[k]; });
    var ort = SCORM.get('cmi.location');
    if (ort && etappeIndex(ort) >= 0) z.cur = ort;
    return z;
  }

  function ia(id) { if (!S.ia[id]) S.ia[id] = { d: 0, a: {} }; if (!S.ia[id].a) S.ia[id].a = {}; return S.ia[id]; }

  function setzeWert(el, wert) {
    wert = String(wert);
    if (gesetzt[el] === wert) return true;
    var ok = SCORM.set(el, wert);
    if (ok) gesetzt[el] = wert;
    return ok;
  }

  function speichern(sofort) {
    var json = JSON.stringify(S);
    if (json.length > 60000) {
      // Sicherheitsnetz: ältere Verlaufsdaten kürzen
      S.t.hist = S.t.hist.slice(-5);
      json = JSON.stringify(S);
    }
    setzeWert('cmi.suspend_data', json);
    setzeWert('cmi.location', S.cur);
    statusAbgleichen();
    clearTimeout(speicherTimer);
    if (sofort) commitJetzt();
    else speicherTimer = setTimeout(commitJetzt, 1500);
  }

  function commitJetzt() {
    var ok = SCORM.commit();
    var anzeige = $('#speicherstatus');
    if (anzeige) {
      anzeige.textContent = ok ? 'Gespeichert' : 'Speichern fehlgeschlagen';
      anzeige.style.color = ok ? '' : 'var(--bad)';
    }
    aktualisiereDebug();
  }

  function etappeErledigt(e) {
    if (e.test) return S.t.n > 0;
    var pflichtOk = e.pflicht.every(function (id) { return ia(id).d === 1; });
    var mcOk = !e.mc || !!S.mc[e.mc];
    return pflichtOk && mcOk;
  }
  function vorTestAlleErledigt() {
    return ETAPPEN.filter(function (e) { return !e.test; }).every(function (e) { return !!S.done[e.id]; });
  }
  function zugaenglich(i) {
    var e = ETAPPEN[i];
    if (S.done[e.id]) return true;
    if (S.u || M.alleOffen) return true;
    if (i === 0) return true;
    if (e.test) return vorTestAlleErledigt();
    return !!S.done[ETAPPEN[i - 1].id];
  }
  function abgeschlossen() { return ETAPPEN.filter(function (e) { return e.id !== 'e00' && !!S.done[e.id]; }).length; }
  function fortschritt() { return abgeschlossen() / (ETAPPEN.length - 1); }

  function statusAbgleichen() {
    var p = fortschritt();
    setzeWert('cmi.progress_measure', p.toFixed(2));
    var fertig = vorTestAlleErledigt() && S.t.n > 0;
    setzeWert('cmi.completion_status', fertig ? 'completed' : 'incomplete');
    if (S.t.n > 0 && S.t.best !== null) {
      setzeWert('cmi.score.min', '0');
      setzeWert('cmi.score.max', '100');
      setzeWert('cmi.score.raw', String(S.t.best));
      setzeWert('cmi.score.scaled', (S.t.best / 100).toFixed(2));
      setzeWert('cmi.success_status', S.t.best >= M.bestehen ? 'passed' : 'failed');
    }
    var n = abgeschlossen(), gesamt = ETAPPEN.length - 1;
    var text = $('#fortschritt-text');
    if (text) text.textContent = n + ' von ' + gesamt + ' Etappen abgeschlossen';
    var balken = $('#fortschritt-balken');
    if (balken) { balken.setAttribute('aria-valuenow', String(n)); balken.setAttribute('aria-valuemax', String(gesamt)); balken.firstElementChild.style.width = Math.round(p * 100) + '%'; }
  }

  function pruefeEtappen() {
    var neu = false;
    ETAPPEN.forEach(function (e) {
      if (e.test && !S.done[e.id] && etappeErledigt(e)) { S.done[e.id] = 1; neu = true; }
    });
    if (neu) { zeichneNavigation(); speichern(true); }
    Object.keys(abschlussUpdater).forEach(function (k) { abschlussUpdater[k](); });
    return neu;
  }

  function erledigt(id) {
    var z = ia(id);
    var vorher = z.d;
    z.d = 1;
    if (kopfUpdater[id]) kopfUpdater[id]();
    if (!vorher) { pruefeEtappen(); speichern(true); }
    else speichern();
  }

  /* ================================================================ Navigation */
  function zeichneNavigation() {
    var liste = $('#lernpfad');
    leeren(liste);
    ETAPPEN.forEach(function (e, i) {
      var status = S.done[e.id] ? 'erledigt' : (zugaenglich(i) ? 'offen' : 'gesperrt');
      var statusText = status === 'erledigt' ? 'abgeschlossen' : (status === 'offen' ? 'offen' : 'noch gesperrt');
      var knopf = h('button', {
        type: 'button', class: 'etappe-knopf', 'data-status': status, 'data-id': e.id,
        'aria-label': 'Etappe ' + e.nr + ': ' + e.titel + ', ' + statusText,
        'aria-current': S.cur === e.id ? 'step' : null,
        onclick: function () { oeffneEtappe(e.id, true); }
      },
        h('span', { class: 'pad', 'aria-hidden': 'true', text: e.nr }),
        h('span', { 'aria-hidden': 'true' }, h('span', { class: 'lbl', text: e.titel }))
      );
      liste.appendChild(h('li', { class: status === 'erledigt' ? 'done' : (status === 'gesperrt' ? 'zu' : '') }, knopf));
    });
  }

  function meldeGesperrt(i) {
    var e = ETAPPEN[i];
    var text = e.test
      ? 'Die Lernkontrolle öffnet sich, wenn die Etappen 0 bis ' + ETAPPEN[i - 1].nr + ' abgeschlossen sind.'
      : 'Etappe ' + e.nr + ' öffnet sich, wenn Etappe ' + ETAPPEN[i - 1].nr + ' abgeschlossen ist.';
    var zeile = $('#pfad-meldung');
    zeile.textContent = text;
    zeile.hidden = false;
    clearTimeout(zeile._timer);
    zeile._timer = setTimeout(function () { zeile.hidden = true; }, 7000);
  }

  function oeffneEtappe(id, vonNutzer) {
    var i = etappeIndex(id);
    if (i < 0) return;
    if (!zugaenglich(i)) { meldeGesperrt(i); return; }
    $('#pfad-meldung').hidden = true;
    S.cur = id;
    $$('section.etappe').forEach(function (sec) { sec.hidden = sec.getAttribute('data-etappe') !== id; });
    var sec = $('section.etappe[data-etappe="' + id + '"]');
    renderEtappe(sec, ETAPPEN[i]);
    zeichneNavigation();
    document.title = M.kuerzel + ' · ' + ETAPPEN[i].titel;
    if (vonNutzer) {
      window.scrollTo(0, 0);
      var kopf = sec.querySelector('h1');
      if (kopf) { kopf.setAttribute('tabindex', '-1'); kopf.focus({ preventScroll: true }); }
    }
    speichern();
  }

  function renderEtappe(sec, e) {
    if (gerenderteEtappen[e.id]) return;
    gerenderteEtappen[e.id] = true;
    $$('[data-uebung]', sec).forEach(function (box) { baueUebung(box, box.getAttribute('data-uebung')); });
    $$('[data-minicheck]', sec).forEach(function (box) { baueMinicheck(box, box.getAttribute('data-minicheck')); });
    if (e.test) { baueTest($('#test-bereich')); baueIhk($('#ihk-bereich')); }
    sec.appendChild(baueAbschluss(e));
  }

  function baueAbschluss(e) {
    var i = etappeIndex(e.id);
    var naechste = ETAPPEN[i + 1];
    var vorige = ETAPPEN[i - 1];
    var info = h('p', { class: 'offen', 'aria-live': 'polite' });
    var zurueck = vorige ? h('button', { type: 'button', class: 'btn zwei', text: 'Zurück', onclick: function () { oeffneEtappe(vorige.id, true); } }) : null;
    var weiter = h('button', { type: 'button', class: 'btn' });
    var ohne = (M.alleOffen && naechste && !e.test && e.id !== 'e00') ? h('button', { type: 'button', class: 'btn zwei', text: 'Weiter ohne Abschluss', onclick: function () { oeffneEtappe(naechste.id, true); } }) : null;
    var box = h('div', { class: 'next' }, info, h('div', { class: 'knopfreihe' }, zurueck, ohne, e.test ? null : weiter));
    weiter.addEventListener('click', function () {
      if (e.id === 'e00') { ia('e00-start').d = 1; }
      if (!S.done[e.id]) {
        if (!etappeErledigt(e)) return;
        S.done[e.id] = 1;
        zeichneNavigation();
        aktualisieren();
        speichern(true);
      }
      if (naechste) oeffneEtappe(naechste.id, true);
    });
    function aktualisieren() {
      leeren(info);
      if (e.id === 'e00') {
        info.textContent = 'Weiter mit Etappe 1';
        weiter.textContent = 'Los geht’s';
        weiter.disabled = false;
        return;
      }
      if (e.test) {
        info.textContent = S.t.n > 0 ? 'Lernkontrolle bearbeitet. Bester Versuch: ' + S.t.best + ' %.' : 'Die Lernkontrolle gilt als bearbeitet, sobald Sie den Test einmal abgegeben haben.';
        return;
      }
      var offen = e.pflicht.filter(function (id) { return ia(id).d !== 1; }).map(function (id) { return U[id].titel; });
      if (e.mc && !S.mc[e.mc]) offen.push('Mini-Check');
      if (ohne) ohne.hidden = !!S.done[e.id];
      if (S.done[e.id]) {
        info.className = 'offen fertig';
        info.textContent = '✓ Etappe abgeschlossen';
        weiter.textContent = naechste ? 'Weiter mit Etappe ' + naechste.nr : 'Fertig';
        weiter.disabled = !naechste;
      } else if (offen.length) {
        info.className = 'offen';
        info.appendChild(h('strong', { text: 'Noch offen: ' }));
        info.appendChild(document.createTextNode(offen.join(', ')));
        weiter.textContent = 'Etappe abschließen';
        weiter.disabled = true;
      } else {
        info.className = 'offen fertig';
        info.textContent = 'Alle Pflichtaufgaben erledigt.';
        weiter.textContent = 'Etappe abschließen';
        weiter.disabled = false;
      }
    }
    abschlussUpdater[e.id] = aktualisieren;
    aktualisieren();
    return box;
  }

  /* ================================================================ Allgemeine Bausteine */
  function bauTabs(root) {
    var knoepfe = $$('.tab-knopf', root);
    var panels = $$('.tab-panel', root);
    var basis = 'tab-' + Math.random().toString(36).slice(2, 8);
    knoepfe.forEach(function (k, i) {
      var id = basis + '-' + i;
      k.id = id + '-k';
      k.setAttribute('aria-controls', id + '-p');
      panels[i].id = id + '-p';
      panels[i].setAttribute('aria-labelledby', id + '-k');
      k.addEventListener('click', function () { waehle(i); });
      k.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
          var n = (i + (ev.key === 'ArrowRight' ? 1 : -1) + knoepfe.length) % knoepfe.length;
          waehle(n); knoepfe[n].focus(); ev.preventDefault();
        }
      });
    });
    function waehle(n) {
      knoepfe.forEach(function (k, i) { k.setAttribute('aria-selected', i === n ? 'true' : 'false'); k.tabIndex = i === n ? 0 : -1; panels[i].hidden = i !== n; });
      root.dispatchEvent(new CustomEvent('tabwechsel', { detail: n }));
    }
    waehle(0);
    return { waehle: waehle };
  }

  function bauStepper(root) {
    var schritte = $$('.schritt', root);
    var aktuell = 0;
    var nav = h('div', { class: 'stepper-nav' });
    var kreise = schritte.map(function (s, i) {
      var titel = s.querySelector('h3') ? s.querySelector('h3').textContent : 'Schritt ' + (i + 1);
      return h('button', { type: 'button', class: 'schritt-kreis', 'aria-label': 'Schritt ' + (i + 1) + ': ' + titel, text: String(i + 1), onclick: function () { zeige(i); } });
    });
    kreise.forEach(function (k, i) { if (i > 0) nav.appendChild(h('span', { class: 'linie', 'aria-hidden': 'true' })); nav.appendChild(k); });
    var zurueck = h('button', { type: 'button', class: 'btn zwei klein', text: 'Zurück', onclick: function () { zeige(aktuell - 1); } });
    var vor = h('button', { type: 'button', class: 'btn klein', text: 'Weiter', onclick: function () { zeige(aktuell + 1); } });
    var zaehler = h('span', { class: 'zahl', 'aria-live': 'polite' });
    root.insertBefore(nav, root.firstChild);
    root.appendChild(h('div', { class: 'knopfreihe' }, zurueck, vor, zaehler));
    function zeige(i) {
      aktuell = Math.max(0, Math.min(schritte.length - 1, i));
      schritte.forEach(function (s, j) { s.hidden = j !== aktuell; });
      kreise.forEach(function (k, j) { if (j === aktuell) k.setAttribute('aria-current', 'step'); else k.removeAttribute('aria-current'); });
      zurueck.disabled = aktuell === 0;
      vor.disabled = aktuell === schritte.length - 1;
      zaehler.textContent = 'Schritt ' + (aktuell + 1) + ' von ' + schritte.length;
    }
    zeige(0);
  }

  function bauFlip(k) {
    k.addEventListener('click', function () {
      var an = k.getAttribute('aria-pressed') !== 'true';
      k.setAttribute('aria-pressed', an ? 'true' : 'false');
      k.querySelector('.vorn').hidden = an;
      k.querySelector('.hinten').hidden = !an;
      k.querySelector('.dreh').textContent = an ? 'Zurückdrehen' : 'Umdrehen';
    });
  }

  /* ---------------- Lernvideos: freiwillig, gilt ab 90 % Laufzeit als angesehen, Position wird gemerkt */
  function bauVideo(fig) {
    var id = fig.getAttribute('data-video');
    var v = fig.querySelector('video');
    var status = fig.querySelector('[data-video-status]');
    var fehlt = fig.querySelector('.video-fehlt');
    if (!v) return;
    var st = ia(id);
    function zeigeStatus() {
      var d = st.d === 1;
      var sek = Math.floor(v.duration || 0);
      status.textContent = d ? '✓ angesehen' : 'freiwillig';
      status.className = d ? 'status status-erledigt' : 'status';
    }
    function nichtDa() { v.hidden = true; if (fehlt) fehlt.hidden = false; if (status) status.textContent = 'freiwillig'; }
    var quelle = v.querySelector('source');
    if (quelle) quelle.addEventListener('error', nichtDa);
    v.addEventListener('error', nichtDa);
    v.addEventListener('loadedmetadata', function () {
      zeigeStatus();
      if (st.a.p && st.a.p < v.duration - 5 && st.d !== 1) { try { v.currentTime = st.a.p; } catch (e) { /* egal */ } }
    });
    var zuletzt = 0;
    v.addEventListener('timeupdate', function () {
      if (!v.duration) return;
      var jetzt = Math.floor(v.currentTime);
      if (st.d !== 1 && v.currentTime / v.duration >= 0.9) { st.d = 1; zeigeStatus(); speichern(); }
      if (Math.abs(jetzt - zuletzt) >= 15) { zuletzt = jetzt; st.a.p = jetzt; speichern(); }
    });
    v.addEventListener('pause', function () { st.a.p = Math.floor(v.currentTime); speichern(); });
    v.addEventListener('ended', function () { st.a.p = 0; if (st.d !== 1) st.d = 1; zeigeStatus(); speichern(); });
    zeigeStatus();
  }

  var pop = null, popQuelle = null;
  function bauBegriffe() {
    pop = h('div', { class: 'begriff-pop', role: 'tooltip', id: 'begriff-pop', hidden: true });
    document.body.appendChild(pop);
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.begriff') : null;
      if (b) {
        ev.stopPropagation();
        if (popQuelle === b && !pop.hidden) { schliessePop(); return; }
        zeigePop(b);
      } else if (!pop.contains(ev.target)) schliessePop();
    });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') schliessePop(); });
    window.addEventListener('resize', schliessePop);
    $$('.begriff').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'begriff-pop'); });
  }
  function zeigePop(b) {
    if (popQuelle) popQuelle.setAttribute('aria-expanded', 'false');
    popQuelle = b;
    leeren(pop);
    pop.appendChild(h('strong', { text: b.textContent }));
    pop.appendChild(h('span', { text: b.getAttribute('data-def') }));
    pop.hidden = false;
    var r = b.getBoundingClientRect();
    var breite = Math.min(340, window.innerWidth - 32);
    var links = Math.max(16, Math.min(r.left + window.scrollX, window.scrollX + window.innerWidth - breite - 16));
    pop.style.left = links + 'px';
    pop.style.top = (r.bottom + window.scrollY + 8) + 'px';
    b.setAttribute('aria-expanded', 'true');
  }
  function schliessePop() {
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    if (popQuelle) popQuelle.setAttribute('aria-expanded', 'false');
    popQuelle = null;
  }

  function rueckmeldung(ok, kurz, lang) {
    return h('div', { class: 'rueckmeldung ' + (ok === null ? '' : (ok ? 'ok' : 'falsch')), role: 'status' },
      h('span', { class: 'kurz', text: kurz }), lang ? h('span', { text: lang }) : null);
  }

  /* ================================================================ Übungsrahmen */
  var STUFENNAME = { basis: 'Basis', standard: 'Standard', zusatz: 'Zusatz' };

  function baueUebung(box, id) {
    var cfg = U[id];
    if (!cfg) return;
    var pflicht = !!etappeVon(id);
    box.className = 'box task';
    box.setAttribute('id', 'uebung-' + id);
    var stufe = cfg.stufe;
    var chip = h('span', { class: 'chip' + (stufe ? ' ' + stufe : ''), text: stufe ? STUFENNAME[stufe] : (cfg.art || 'Übung') });
    var status = h('span', { class: 'status' });
    box.appendChild(h('div', { class: 'task-head' }, chip, h('h3', { text: cfg.titel }), status));
    if (cfg.auftrag) box.appendChild(h('p', { class: 'uebung-auftrag', text: cfg.auftrag }));
    var koerper = h('div', { class: 'uebung-koerper', style: 'display:grid;gap:14px;min-width:0' });
    box.appendChild(koerper);
    kopfUpdater[id] = function () {
      var d = ia(id).d === 1;
      status.textContent = d ? '✓ erledigt' : (pflicht ? 'Pflicht' : 'freiwillig');
      status.className = d ? 'status status-erledigt' : 'status';
    };
    kopfUpdater[id]();
    var r = RENDERER[cfg.typ];
    if (r) r(koerper, id, cfg, ia(id));
  }

  var RENDERER = {};

  /* ---------------- Sortieren in Fächer */
  RENDERER.sort = function (k, id, cfg, st) {
    if (!st.a.platz) st.a.platz = {};
    var gewaehlt = null;
    var kartenEl = {};
    var pool = h('div', { class: 'sort-pool', 'aria-label': 'Noch nicht zugeordnete Karten' });
    var faecherEl = {};
    var faecher = h('div', { class: 'sort-faecher' });
    var fb = h('div');
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var reset = h('button', { type: 'button', class: 'btn zwei', text: 'Zurücksetzen' });
    var hinweis = h('span', { class: 'zahl', 'aria-live': 'polite' });

    cfg.faecher.forEach(function (f) {
      var inhalt = h('div', { class: 'fach-inhalt' });
      var ablegen = h('button', { type: 'button', class: 'btn zwei klein', text: 'Hier ablegen', disabled: true, 'aria-label': 'Ausgewählte Karte ablegen in: ' + f.label });
      var fach = h('div', { class: 'fach', 'data-fach': f.id },
        h('div', { class: 'fach-kopf' }, h('strong', { text: f.label }), ablegen), inhalt);
      ablegen.addEventListener('click', function (ev) { ev.stopPropagation(); lege(f.id); });
      fach.addEventListener('click', function (ev) { if (gewaehlt && !ev.target.closest('.karte')) lege(f.id); });
      fach.addEventListener('dragover', function (ev) { ev.preventDefault(); fach.classList.add('ziel-aktiv'); });
      fach.addEventListener('dragleave', function () { fach.classList.remove('ziel-aktiv'); });
      fach.addEventListener('drop', function (ev) { ev.preventDefault(); fach.classList.remove('ziel-aktiv'); lege(f.id); });
      faecherEl[f.id] = { box: fach, inhalt: inhalt, knopf: ablegen };
      faecher.appendChild(fach);
    });
    pool.addEventListener('click', function (ev) { if (gewaehlt && !ev.target.closest('.karte')) lege(null); });
    pool.addEventListener('dragover', function (ev) { ev.preventDefault(); });
    pool.addEventListener('drop', function (ev) { ev.preventDefault(); lege(null); });

    var reihenfolge = mische(cfg.karten, rng(hash(id) + S.seed));
    reihenfolge.forEach(function (c) {
      var karte = h('button', { type: 'button', class: 'karte', draggable: 'true', 'aria-pressed': 'false', 'data-k': c.id },
        h('span', { class: 'txt', text: c.text }), h('span', { class: 'marke', hidden: true }), h('span', { class: 'fb', hidden: true }));
      karte.addEventListener('click', function (ev) { ev.stopPropagation(); waehle(gewaehlt === c.id ? null : c.id); });
      karte.addEventListener('dragstart', function (ev) { waehle(c.id); karte.classList.add('zieht'); try { ev.dataTransfer.setData('text/plain', c.id); ev.dataTransfer.effectAllowed = 'move'; } catch (e) { /* alt */ } });
      karte.addEventListener('dragend', function () { karte.classList.remove('zieht'); });
      kartenEl[c.id] = karte;
    });

    function waehle(kid) {
      gewaehlt = kid;
      Object.keys(kartenEl).forEach(function (x) { kartenEl[x].setAttribute('aria-pressed', x === kid ? 'true' : 'false'); });
      Object.keys(faecherEl).forEach(function (f) { faecherEl[f].knopf.disabled = !kid; });
      hinweis.textContent = kid ? 'Karte gewählt. Wählen Sie jetzt eine Spalte.' : '';
    }
    function lege(fachId) {
      if (!gewaehlt) return;
      if (fachId) st.a.platz[gewaehlt] = fachId; else delete st.a.platz[gewaehlt];
      var karte = kartenEl[gewaehlt];
      karte.classList.remove('ok', 'falsch');
      karte.querySelector('.marke').hidden = true;
      karte.querySelector('.fb').hidden = true;
      waehle(null);
      verteile();
      speichern();
    }
    function verteile() {
      reihenfolge.forEach(function (c) {
        var ziel = st.a.platz[c.id];
        var karte = kartenEl[c.id];
        (ziel && faecherEl[ziel] ? faecherEl[ziel].inhalt : pool).appendChild(karte);
      });
      var offen = cfg.karten.filter(function (c) { return !st.a.platz[c.id]; }).length;
      pruefen.disabled = offen > 0;
      pruefen.textContent = offen > 0 ? 'Prüfen (noch ' + offen + ' Karten)' : 'Prüfen';
    }
    function auswerten(still) {
      var richtig = 0;
      cfg.karten.forEach(function (c) {
        var karte = kartenEl[c.id];
        var ok = st.a.platz[c.id] === c.r;
        if (ok) richtig++;
        karte.classList.remove('ok', 'falsch');
        karte.classList.add(ok ? 'ok' : 'falsch');
        var marke = karte.querySelector('.marke');
        marke.hidden = false;
        var richtigesFach = cfg.faecher.filter(function (f) { return f.id === c.r; })[0];
        marke.textContent = ok ? '✓ Richtig' : '✗ Gehört zu: ' + richtigesFach.label;
        var t = karte.querySelector('.fb');
        t.hidden = false;
        t.textContent = c.fb;
      });
      leeren(fb);
      var alle = richtig === cfg.karten.length;
      fb.appendChild(rueckmeldung(alle, richtig + ' von ' + cfg.karten.length + ' richtig.',
        alle ? 'Sehr gut. Lesen Sie die Begründungen auf den Karten.' : 'Verschieben Sie die rot markierten Karten und prüfen Sie erneut.'));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    reset.addEventListener('click', function () {
      st.a.platz = {};
      Object.keys(kartenEl).forEach(function (x) { kartenEl[x].classList.remove('ok', 'falsch'); kartenEl[x].querySelector('.marke').hidden = true; kartenEl[x].querySelector('.fb').hidden = true; });
      leeren(fb);
      waehle(null); verteile(); speichern();
    });
    k.appendChild(pool);
    k.appendChild(faecher);
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen, reset, hinweis));
    k.appendChild(fb);
    verteile();
    if (st.a.geprueft && Object.keys(st.a.platz).length === cfg.karten.length) auswerten(true);
  };

  /* ---------------- Zuordnen mit Auswahllisten */
  RENDERER.match = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = [];
    var liste = h('div', { class: 'zuord' });
    var selects = [];
    var fbs = [];
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var fb = h('div');
    var optionen = cfg.optionen.slice();
    cfg.zeilen.forEach(function (z, i) {
      var sid = id + '-z' + i;
      var sel = h('select', { class: 'auswahl', id: sid },
        h('option', { value: '', text: 'Bitte wählen' }),
        optionen.map(function (o) { return h('option', { value: o, text: o }); }));
      sel.value = st.a.w[i] || '';
      sel.addEventListener('change', function () {
        st.a.w[i] = sel.value; sel.classList.remove('ok', 'falsch'); fbs[i].hidden = true; aktiv(); speichern();
      });
      var f = h('p', { class: 'fb', hidden: true });
      selects.push(sel); fbs.push(f);
      liste.appendChild(h('div', { class: 'zuord-zeile' }, h('label', { for: sid, text: z.text }), sel, f));
    });
    function aktiv() {
      var offen = selects.filter(function (s) { return !s.value; }).length;
      pruefen.disabled = offen > 0;
      pruefen.textContent = offen > 0 ? 'Prüfen (noch ' + offen + ' offen)' : 'Prüfen';
    }
    function auswerten(still) {
      var richtig = 0;
      cfg.zeilen.forEach(function (z, i) {
        var ok = selects[i].value === z.r;
        if (ok) richtig++;
        selects[i].classList.remove('ok', 'falsch');
        selects[i].classList.add(ok ? 'ok' : 'falsch');
        fbs[i].hidden = false;
        fbs[i].className = 'fb ' + (ok ? 'ok' : 'falsch');
        fbs[i].textContent = (ok ? '✓ Richtig. ' : '✗ Richtig ist: ' + z.r + '. ') + z.fb;
      });
      leeren(fb);
      var alle = richtig === cfg.zeilen.length;
      fb.appendChild(rueckmeldung(alle, richtig + ' von ' + cfg.zeilen.length + ' richtig.', alle ? 'Alles richtig zugeordnet.' : 'Korrigieren Sie die rot markierten Zeilen und prüfen Sie erneut.'));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    k.appendChild(liste);
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    aktiv();
    if (st.a.geprueft && selects.every(function (s) { return s.value; })) auswerten(true);
  };

  /* ---------------- Lückentext */
  RENDERER.cloze = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var absatz = h('p', { class: 'lueckentext' });
    var selects = {};
    var teile = cfg.text.split(/(\{\{\w+\}\})/);
    var nr = 0;
    var zufall = rng(hash(id) + S.seed);
    teile.forEach(function (t) {
      var m = /^\{\{(\w+)\}\}$/.exec(t);
      if (!m) { absatz.appendChild(document.createTextNode(t)); return; }
      nr++;
      var l = cfg.luecken[m[1]];
      var sel = h('select', { 'aria-label': 'Lücke ' + nr },
        h('option', { value: '', text: '…' }), mische(l.opt, zufall).map(function (o) { return h('option', { value: o, text: o }); }));
      sel.value = st.a.w[m[1]] || '';
      sel.addEventListener('change', function () { st.a.w[m[1]] = sel.value; sel.classList.remove('ok', 'falsch'); aktiv(); speichern(); });
      selects[m[1]] = sel;
      absatz.appendChild(sel);
    });
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var fb = h('div');
    function aktiv() {
      var offen = Object.keys(selects).filter(function (x) { return !selects[x].value; }).length;
      pruefen.disabled = offen > 0;
    }
    function auswerten(still) {
      var richtig = 0, alle = Object.keys(selects).length;
      Object.keys(selects).forEach(function (x) {
        var ok = selects[x].value === cfg.luecken[x].r;
        if (ok) richtig++;
        selects[x].classList.remove('ok', 'falsch');
        selects[x].classList.add(ok ? 'ok' : 'falsch');
      });
      leeren(fb);
      var loesung = cfg.text.replace(/\{\{(\w+)\}\}/g, function (_, x) { return cfg.luecken[x].r; });
      fb.appendChild(rueckmeldung(richtig === alle, richtig + ' von ' + alle + ' Lücken richtig.', richtig === alle ? null : 'Vollständig: ' + loesung));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    k.appendChild(absatz);
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    aktiv();
    if (st.a.geprueft && Object.keys(selects).every(function (x) { return selects[x].value; })) auswerten(true);
  };

  /* ---------------- Entscheidungskarten mit Sofort-Rückmeldung */
  RENDERER.entscheid = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var raster = h('div', { class: 'faelle' + (cfg.faelle.some(function (f) { return !!f.ausgabe; }) ? ' breit' : '') });
    cfg.faelle.forEach(function (f, i) {
      var fb = h('div');
      var knoepfe = cfg.optionen.map(function (o) {
        return h('button', { type: 'button', class: 'btn zwei klein', 'aria-pressed': 'false', text: o, onclick: function () { st.a.w[i] = o; zeige(); speichern(); pruefe(); } });
      });
      function zeige() {
        var w = st.a.w[i];
        knoepfe.forEach(function (b) { b.setAttribute('aria-pressed', b.textContent === w ? 'true' : 'false'); b.className = 'btn klein' + (b.textContent === w ? '' : ' zwei'); });
        leeren(fb);
        if (w) fb.appendChild(rueckmeldung(w === f.r, w === f.r ? '✓ Passt.' : '✗ Eher nicht. Empfehlung: ' + f.r + '.', f.fb));
      }
      raster.appendChild(h('article', { class: 'fall' }, h('h4', { text: f.kopf }), h('p', { text: f.text }), f.ausgabe ? h('pre', { class: 'ausgabe', text: f.ausgabe }) : null, h('div', { class: 'knopfreihe', role: 'group', 'aria-label': 'Antwort für ' + f.kopf }, knoepfe), fb));
      zeige();
    });
    function pruefe() {
      var alle = cfg.faelle.every(function (_, i) { return !!st.a.w[i]; });
      if (alle && !ia(id).d) erledigt(id);
    }
    k.appendChild(raster);
  };

  /* ---------------- Reihenfolge bilden (Übung) */
  RENDERER.reihe = function (k, id, cfg, st) {
    var n = cfg.items.length;
    if (!st.a.f || st.a.f.length !== n) {
      var start = mische(bereich(n), rng(hash(id) + S.seed));
      if (start.every(function (x, i) { return x === i; })) start.reverse();
      st.a.f = start;
    }
    var ol = h('ol', { class: 'reihe-liste' });
    var fb = h('div');
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var geloest = ia(id).d === 1;
    function zeichne(markiert) {
      leeren(ol);
      st.a.f.forEach(function (orig, pos) {
        var hoch = h('button', { type: 'button', class: 'btn zwei klein', 'aria-label': cfg.items[orig] + ' nach oben', text: '↑', disabled: geloest || pos === 0, onclick: function () { tausche(pos, pos - 1); } });
        var runter = h('button', { type: 'button', class: 'btn zwei klein', 'aria-label': cfg.items[orig] + ' nach unten', text: '↓', disabled: geloest || pos === n - 1, onclick: function () { tausche(pos, pos + 1); } });
        var li = h('li', { class: 'reihe-eintrag' }, h('span', { class: 'pos', text: (pos + 1) + '.' }), h('span', { class: 'txt', text: cfg.items[orig] }), hoch, runter);
        if (markiert) li.style.borderColor = orig === pos ? 'var(--ok)' : 'var(--bad)';
        ol.appendChild(li);
      });
    }
    function tausche(a, b) {
      var t = st.a.f[a]; st.a.f[a] = st.a.f[b]; st.a.f[b] = t;
      leeren(fb); zeichne(false);
      var knopf = ol.querySelectorAll('button')[b * 2 + (b < a ? 0 : 1)];
      if (knopf && !knopf.disabled) knopf.focus();
      speichern();
    }
    pruefen.addEventListener('click', function () {
      var richtig = st.a.f.filter(function (orig, pos) { return orig === pos; }).length;
      leeren(fb);
      if (richtig === n) {
        geloest = true; pruefen.disabled = true;
        zeichne(true);
        fb.appendChild(rueckmeldung(true, '✓ Alles in der richtigen Reihenfolge.', cfg.fb));
        erledigt(id);
      } else {
        zeichne(true);
        fb.appendChild(rueckmeldung(false, richtig + ' von ' + n + ' Einträgen stehen schon richtig.', 'Grün umrandet ist richtig. Verschieben Sie die rot umrandeten Einträge und prüfen Sie erneut.'));
        speichern();
      }
    });
    k.appendChild(h('p', { class: 'erklaerung', text: 'Ordnen Sie mit den Pfeilen.' }));
    k.appendChild(ol);
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    zeichne(geloest);
    if (geloest) { pruefen.disabled = true; fb.appendChild(rueckmeldung(true, '✓ Alles in der richtigen Reihenfolge.', cfg.fb)); }
  };

  /* ================================================================ IT.VII.01: Lastenheft und Pflichtenheft */

  /* ---------------- Lastenheft lesen: Abschnitte eines echten Dokuments der Gliederung zuordnen */
  RENDERER.lastenheft = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var sels = {}, fbs = {};
    var blatt = h('article', { class: 'dok-blatt', 'aria-label': cfg.dokTitel });
    blatt.appendChild(h('div', { class: 'dok-kopf' },
      h('p', { class: 'dok-art', text: cfg.dokArt }),
      h('h4', { class: 'dok-titel', text: cfg.dokTitel }),
      h('dl', { class: 'dok-meta' }, cfg.meta.map(function (m) { return [h('dt', { text: m[0] }), h('dd', { text: m[1] })]; }))));
    cfg.abschnitte.forEach(function (a, i) {
      var sid = id + '-a' + i;
      var sel = h('select', { class: 'auswahl', id: sid },
        h('option', { value: '', text: 'Welcher Gliederungspunkt?' }),
        cfg.optionen.map(function (o) { return h('option', { value: o, text: o }); }));
      sel.value = st.a.w[i] || '';
      sel.addEventListener('change', function () { st.a.w[i] = sel.value; sel.classList.remove('ok', 'falsch'); fbs[i].hidden = true; aktiv(); speichern(); });
      sels[i] = sel;
      fbs[i] = h('p', { class: 'fb', hidden: true });
      var inhalt = a.liste
        ? h('ul', { class: 'dok-liste' }, a.liste.map(function (z) { return h('li', { text: z }); }))
        : h('p', { text: a.text });
      blatt.appendChild(h('section', { class: 'dok-abschnitt' },
        h('div', { class: 'dok-abschnitt-kopf' }, h('span', { class: 'dok-nr', text: (i + 1) + '.' }), h('label', { for: sid, class: 'sr', text: 'Abschnitt ' + (i + 1) + ': Gliederungspunkt wählen' }), sel),
        inhalt, fbs[i]));
    });
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var fb = h('div');
    function aktiv() {
      var offen = cfg.abschnitte.filter(function (_, i) { return !sels[i].value; }).length;
      pruefen.disabled = offen > 0;
      pruefen.textContent = offen > 0 ? 'Prüfen (noch ' + offen + ' offen)' : 'Prüfen';
    }
    function auswerten(still) {
      var richtig = 0;
      cfg.abschnitte.forEach(function (a, i) {
        var ok = sels[i].value === a.r;
        if (ok) richtig++;
        sels[i].classList.remove('ok', 'falsch'); sels[i].classList.add(ok ? 'ok' : 'falsch');
        fbs[i].hidden = false;
        fbs[i].className = 'fb ' + (ok ? 'ok' : 'falsch');
        fbs[i].textContent = (ok ? '✓ Richtig. ' : '✗ Richtig ist: ' + a.r + '. ') + a.fb;
      });
      leeren(fb);
      var alle = richtig === cfg.abschnitte.length;
      fb.appendChild(rueckmeldung(alle, richtig + ' von ' + cfg.abschnitte.length + ' Abschnitten richtig erkannt.', alle ? cfg.fertig : 'Korrigieren Sie die rot markierten Abschnitte und prüfen Sie erneut.'));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    k.appendChild(h('div', { class: 'dok-rahmen' }, blatt));
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    aktiv();
    if (st.a.geprueft && cfg.abschnitte.every(function (_, i) { return sels[i].value; })) auswerten(true);
  };

  /* ---------------- Fehlerjagd: Schwachstellen in einem Entwurf markieren */
  RENDERER.fehlerjagd = function (k, id, cfg, st) {
    if (!st.a.m) st.a.m = {};
    var zeilenEl = [];
    var zaehler = h('span', { class: 'zahl', 'aria-live': 'polite' });
    var blatt = h('div', { class: 'dok-blatt jagd' },
      h('div', { class: 'dok-kopf' }, h('p', { class: 'dok-art', text: cfg.dokArt }), h('h4', { class: 'dok-titel', text: cfg.dokTitel })));
    var liste = h('ol', { class: 'jagd-liste' });
    cfg.zeilen.forEach(function (z, i) {
      var knopf = h('button', { type: 'button', class: 'jagd-zeile', 'aria-pressed': st.a.m[i] ? 'true' : 'false' },
        h('span', { class: 'jagd-id', text: z.nr }), h('span', { class: 'txt', text: z.text }), h('span', { class: 'jagd-marke', 'aria-hidden': 'true', text: '⚑' }));
      var fbz = h('div', { class: 'jagd-fb', hidden: true });
      knopf.addEventListener('click', function () {
        if (ia(id).d && st.a.geprueft) { st.a.geprueft = 0; }
        st.a.m[i] = st.a.m[i] ? 0 : 1;
        knopf.setAttribute('aria-pressed', st.a.m[i] ? 'true' : 'false');
        zeilenEl.forEach(function (x) { x.knopf.classList.remove('ok', 'falsch', 'verpasst'); x.fb.hidden = true; });
        leeren(fb); zaehle(); speichern();
      });
      zeilenEl.push({ knopf: knopf, fb: fbz });
      liste.appendChild(h('li', null, knopf, fbz));
    });
    blatt.appendChild(liste);
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Markierungen prüfen' });
    var fb = h('div');
    function zaehle() {
      var n = Object.keys(st.a.m).filter(function (x) { return st.a.m[x]; }).length;
      zaehler.textContent = n + (n === 1 ? ' Zeile' : ' Zeilen') + ' markiert';
      pruefen.disabled = n === 0;
    }
    function auswerten(still) {
      var treffer = 0, fehlalarm = 0, verpasst = 0, soll = 0;
      cfg.zeilen.forEach(function (z, i) {
        var markiert = !!st.a.m[i], fehler = !!z.fehler;
        if (fehler) soll++;
        var x = zeilenEl[i];
        x.knopf.classList.remove('ok', 'falsch', 'verpasst');
        leeren(x.fb);
        if (markiert && fehler) { treffer++; x.knopf.classList.add('ok'); }
        else if (markiert && !fehler) { fehlalarm++; x.knopf.classList.add('falsch'); }
        else if (!markiert && fehler) { verpasst++; x.knopf.classList.add('verpasst'); }
        if (markiert || fehler) {
          x.fb.hidden = false;
          x.fb.appendChild(h('p', { class: 'jagd-urteil', text: fehler ? (markiert ? '✓ Gefunden: ' : '✗ Übersehen: ') + z.fehler : '✗ Diese Zeile ist in Ordnung.' }));
          x.fb.appendChild(h('p', { text: z.fb }));
          if (z.besser) x.fb.appendChild(h('p', { class: 'jagd-besser' }, h('strong', { text: 'Besser: ' }), document.createTextNode(z.besser)));
        } else x.fb.hidden = true;
      });
      leeren(fb);
      var alle = treffer === soll && fehlalarm === 0;
      fb.appendChild(rueckmeldung(alle, treffer + ' von ' + soll + ' Schwachstellen gefunden' + (fehlalarm ? ', ' + fehlalarm + ' Zeile(n) zu Unrecht markiert.' : '.'),
        alle ? cfg.fertig : 'Lesen Sie die Begründungen. Sie können Markierungen ändern und erneut prüfen.'));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    k.appendChild(h('p', { class: 'erklaerung', text: 'Klicken oder tippen Sie auf eine Zeile, um sie zu markieren. Ein zweiter Klick nimmt die Markierung zurück.' }));
    k.appendChild(h('div', { class: 'dok-rahmen' }, blatt));
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen, zaehler));
    k.appendChild(fb);
    zaehle();
    if (st.a.geprueft) auswerten(true);
  };

  /* ---------------- Roter Faden: Pflichtenheft-Einträge den Lastenheft-Anforderungen zuordnen und die Lücke finden */
  RENDERER.roterfaden = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var lhIds = cfg.lh.map(function (x) { return x.id; });
    var lhEl = {};
    var lhListe = h('ul', { class: 'rf-lh' });
    cfg.lh.forEach(function (x) {
      var abdeckung = h('span', { class: 'rf-deckung', 'aria-live': 'polite' });
      var li = h('li', { class: 'rf-lh-eintrag' }, h('span', { class: 'rf-id', text: x.id }), h('span', { class: 'txt', text: x.text }), abdeckung);
      lhEl[x.id] = { li: li, deck: abdeckung };
      lhListe.appendChild(li);
    });
    var sels = {}, fbs = {};
    var phListe = h('div', { class: 'rf-ph' });
    cfg.ph.forEach(function (p, i) {
      var sid = id + '-p' + i;
      var sel = h('select', { class: 'auswahl', id: sid }, h('option', { value: '', text: 'setzt um …' }), lhIds.map(function (o) { return h('option', { value: o, text: o }); }));
      sel.value = st.a.w[p.id] || '';
      sel.addEventListener('change', function () { st.a.w[p.id] = sel.value; sel.classList.remove('ok', 'falsch'); fbs[i].hidden = true; aktualisiere(); speichern(); });
      sels[i] = sel;
      fbs[i] = h('p', { class: 'fb', hidden: true });
      phListe.appendChild(h('div', { class: 'rf-ph-eintrag' },
        h('div', { class: 'rf-ph-kopf' }, h('span', { class: 'rf-id ph', text: p.id }), h('label', { for: sid, text: p.text })),
        h('div', { class: 'rf-pfeil' }, h('span', { 'aria-hidden': 'true', text: '→ Lastenheft:' }), sel), fbs[i]));
    });
    var lid = id + '-luecke';
    var luecke = h('select', { class: 'auswahl', id: lid }, h('option', { value: '', text: 'Bitte wählen' }), lhIds.map(function (o) { return h('option', { value: o, text: o }); }));
    luecke.value = st.a.l || '';
    luecke.addEventListener('change', function () { st.a.l = luecke.value; luecke.classList.remove('ok', 'falsch'); aktualisiere(); speichern(); });
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Roten Faden prüfen' });
    var fb = h('div');
    function aktualisiere() {
      var zaehl = {};
      cfg.ph.forEach(function (p, i) { var v = sels[i].value; if (v) (zaehl[v] = zaehl[v] || []).push(p.id); });
      lhIds.forEach(function (x) {
        var d = zaehl[x];
        lhEl[x].deck.textContent = d ? '← ' + d.join(', ') : 'noch ohne Pflichtenheft-Eintrag';
        lhEl[x].li.classList.toggle('gedeckt', !!d);
      });
      var offen = cfg.ph.filter(function (_, i) { return !sels[i].value; }).length + (luecke.value ? 0 : 1);
      pruefen.disabled = offen > 0;
      pruefen.textContent = offen > 0 ? 'Roten Faden prüfen (noch ' + offen + ' offen)' : 'Roten Faden prüfen';
    }
    function auswerten(still) {
      var richtig = 0;
      cfg.ph.forEach(function (p, i) {
        var ok = sels[i].value === p.r;
        if (ok) richtig++;
        sels[i].classList.remove('ok', 'falsch'); sels[i].classList.add(ok ? 'ok' : 'falsch');
        fbs[i].hidden = false; fbs[i].className = 'fb ' + (ok ? 'ok' : 'falsch');
        fbs[i].textContent = (ok ? '✓ ' : '✗ Richtig: ' + p.r + '. ') + p.fb;
      });
      var lok = luecke.value === cfg.luecke.r;
      luecke.classList.remove('ok', 'falsch'); luecke.classList.add(lok ? 'ok' : 'falsch');
      leeren(fb);
      var alle = richtig === cfg.ph.length && lok;
      fb.appendChild(rueckmeldung(alle, richtig + ' von ' + cfg.ph.length + ' Einträgen richtig zugeordnet, Lücke ' + (lok ? 'gefunden' : 'noch nicht gefunden') + '.',
        (lok ? '' : 'Die Lücke ist ' + cfg.luecke.r + '. ') + cfg.luecke.fb));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    k.appendChild(h('div', { class: 'rf-raster' },
      h('div', { class: 'rf-spalte' }, h('p', { class: 'label', text: cfg.lhTitel }), lhListe),
      h('div', { class: 'rf-spalte' }, h('p', { class: 'label', text: cfg.phTitel }), phListe)));
    k.appendChild(h('div', { class: 'feld' }, h('label', { for: lid, text: cfg.luecke.frage }), luecke));
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    aktualisiere();
    if (st.a.geprueft && !pruefen.disabled) auswerten(true);
  };

  /* ---------------- Pflichtenheft-Werkstatt: zu einer Lastenheft-Anforderung Umsetzung und Abnahmekriterium bauen */
  RENDERER.werkstatt = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var vorschau = h('pre', { class: 'ausgabe ws-vorschau', 'aria-live': 'polite' });
    var pruefen = h('button', { type: 'button', class: 'btn', text: 'Einträge prüfen' });
    var kopie = h('button', { type: 'button', class: 'btn zwei', text: 'Kopieren' });
    var fb = h('div');
    var teile = [];
    cfg.anforderungen.forEach(function (a, ai) {
      var box = h('div', { class: 'ws-karte' });
      box.appendChild(h('p', { class: 'ws-lh' }, h('span', { class: 'rf-id', text: a.lh }), document.createTextNode(' ' + a.text)));
      a.felder.forEach(function (f, fi) {
        var key = ai + '.' + fi;
        var sid = id + '-' + ai + '-' + fi;
        var opts = mische(f.opt, rng(hash(sid) + S.seed));
        var fbf = h('p', { class: 'fb', hidden: true });
        var knoepfe = [];
        var t = { key: key, f: f, fb: fbf, a: a, wert: function () { return st.a.w[key] || ''; }, markiere: function (ok) {
          knoepfe.forEach(function (b) { b.classList.remove('ok', 'falsch'); if (b.getAttribute('data-wert') === st.a.w[key]) b.classList.add(ok ? 'ok' : 'falsch'); });
        } };
        var gruppe = h('div', { class: 'ws-wahl', role: 'radiogroup', id: sid, 'aria-labelledby': sid + '-l' });
        opts.forEach(function (o) {
          var b = h('button', { type: 'button', class: 'ws-option', role: 'radio', 'data-wert': o, 'aria-checked': st.a.w[key] === o ? 'true' : 'false', text: o });
          b.addEventListener('click', function () {
            st.a.w[key] = o;
            knoepfe.forEach(function (x) { x.setAttribute('aria-checked', x === b ? 'true' : 'false'); x.classList.remove('ok', 'falsch'); });
            fbf.hidden = true; aktiv(); speichern();
          });
          knoepfe.push(b); gruppe.appendChild(b);
        });
        teile.push(t);
        box.appendChild(h('div', { class: 'feld' }, h('p', { class: 'ws-label', id: sid + '-l', text: f.label }), gruppe, fbf));
      });
      k.appendChild(box);
    });
    function text() {
      return cfg.kopf + '\n\n' + cfg.anforderungen.map(function (a, ai) {
        var titel = a.ph ? (a.ph + ' (zu ' + a.lh + ')') : a.lh;
        return titel + '\n' + a.felder.map(function (f, fi) { return '  ' + f.label + ': ' + (st.a.w[ai + '.' + fi] || '…'); }).join('\n');
      }).join('\n\n');
    }
    function aktiv() {
      vorschau.textContent = text();
      var offen = teile.filter(function (t) { return !t.wert(); }).length;
      pruefen.disabled = offen > 0;
      pruefen.textContent = offen > 0 ? 'Einträge prüfen (noch ' + offen + ' offen)' : 'Einträge prüfen';
    }
    function auswerten(still) {
      var richtig = 0;
      teile.forEach(function (t) {
        var ok = t.wert() === t.f.r;
        if (ok) richtig++;
        t.markiere(ok);
        t.fb.hidden = false; t.fb.className = 'fb ' + (ok ? 'ok' : 'falsch');
        t.fb.textContent = (ok ? '✓ ' : '✗ Besser: ' + t.f.r + '. ') + t.f.fb;
      });
      leeren(fb);
      fb.appendChild(rueckmeldung(richtig === teile.length, richtig + ' von ' + teile.length + ' Feldern passen.', cfg.fertig));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    pruefen.addEventListener('click', function () { auswerten(false); });
    kopie.addEventListener('click', function () { kopieren(text(), kopie); });
    k.appendChild(h('div', null, h('p', { class: 'label', text: cfg.vorschauTitel || 'Vorschau Ihres Ergebnisses' }), vorschau));
    k.appendChild(h('div', { class: 'knopfreihe' }, pruefen));
    k.appendChild(fb);
    aktiv();
    if (st.a.geprueft && !pruefen.disabled) auswerten(true);
  };

  /* ---------------- Bewertungsmatrix */
  RENDERER.matrix = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    var tabelle = h('table', { class: 'tab matrix' });
    var kopf = h('tr', null, h('th', { scope: 'col', text: cfg.zeilenKopf || 'Merkmal' }), cfg.spalten.map(function (s) { return h('th', { scope: 'col', text: s.label }); }));
    tabelle.appendChild(h('thead', null, kopf));
    var koerper = h('tbody');
    var sel = {};
    cfg.zeilen.forEach(function (z) {
      var tr = h('tr', null, h('th', { scope: 'row', text: z.label }));
      cfg.spalten.forEach(function (s) {
        var key = z.id + '.' + s.id;
        var e = h('select', { class: 'auswahl', 'aria-label': z.label + ': ' + s.label },
          h('option', { value: '', text: 'Bitte wählen' }), s.opt.map(function (o) { return h('option', { value: o, text: o }); }));
        e.value = st.a.w[key] || '';
        e.addEventListener('change', function () { st.a.w[key] = e.value; e.classList.remove('ok', 'falsch'); aktiv(); speichern(); });
        sel[key] = e;
        tr.appendChild(h('td', null, e));
      });
      koerper.appendChild(tr);
    });
    tabelle.appendChild(koerper);
    var knopf = h('button', { type: 'button', class: 'btn', text: 'Prüfen' });
    var fb = h('div');
    function aktiv() { knopf.disabled = Object.keys(sel).some(function (x) { return !sel[x].value; }); }
    function auswerten(still) {
      var fehler = [], richtig = 0, gesamt = 0;
      cfg.zeilen.forEach(function (z) {
        cfg.spalten.forEach(function (s) {
          var key = z.id + '.' + s.id; gesamt++;
          var ok = sel[key].value === z.r[s.id];
          sel[key].classList.remove('ok', 'falsch'); sel[key].classList.add(ok ? 'ok' : 'falsch');
          if (ok) richtig++; else fehler.push(z.label + ', ' + s.label + ': richtig ist „' + z.r[s.id] + '“. ' + z.fb[s.id]);
        });
      });
      leeren(fb);
      fb.appendChild(rueckmeldung(fehler.length === 0, richtig + ' von ' + gesamt + ' Feldern richtig.', fehler.length ? null : 'Die Bewertung stimmt in allen Punkten.'));
      if (fehler.length) fb.appendChild(h('ul', { class: 'liste' }, fehler.map(function (f) { return h('li', { text: f }); })));
      if (!still) { st.a.geprueft = 1; erledigt(id); }
    }
    knopf.addEventListener('click', function () { auswerten(false); });
    k.appendChild(h('div', { class: 'tabelle-wrap' }, tabelle));
    k.appendChild(h('div', { class: 'knopfreihe' }, knopf));
    k.appendChild(fb);
    aktiv();
    if (st.a.geprueft && !knopf.disabled) auswerten(true);
  };

  /* ---------------- Praxisauftrag Basis */
  RENDERER['auftrag-basis'] = function (k, id, cfg, st) {
    if (!st.a.w) st.a.w = {};
    if (!st.a.t) st.a.t = {};
    var sels = {}, texte = {};
    var knopf = h('button', { type: 'button', class: 'btn', text: 'Basis abgeben' });
    var loesung = h('div', { hidden: true, style: 'display:grid;gap:16px' });
    var kopie = h('button', { type: 'button', class: 'btn zwei', text: 'Kopieren' });
    cfg.felder.forEach(function (f, i) {
      var sid = id + '-' + f.id;
      var s = h('select', { class: 'auswahl', id: sid }, h('option', { value: '', text: 'Bitte wählen' }), mische(f.opt, rng(hash(sid) + S.seed)).map(function (o) { return h('option', { value: o, text: o }); }));
      s.value = st.a.w[f.id] || '';
      s.addEventListener('change', function () { st.a.w[f.id] = s.value; s.classList.remove('ok', 'falsch'); aktiv(); speichern(); });
      var t = h('textarea', { id: sid + '-b', maxlength: '800', rows: '3' });
      t.value = st.a.t[f.id] || '';
      t.addEventListener('input', function () { st.a.t[f.id] = t.value; aktiv(); speichern(); });
      sels[f.id] = s; texte[f.id] = t;
      k.appendChild(h('div', { class: 'feld' },
        h('label', { for: sid, text: (i + 1) + '. ' + f.frage }), s,
        h('label', { for: sid + '-b', class: 'feld-label', style: 'font-weight:400;color:var(--muted)', text: 'Begründung in ein bis zwei Sätzen' }), t));
    });
    function aktiv() {
      var ok = cfg.felder.every(function (f) { return sels[f.id].value && texte[f.id].value.trim().length >= 15; });
      knopf.disabled = !ok;
    }
    function zeigeLoesung() {
      cfg.felder.forEach(function (f) { var ok = sels[f.id].value === f.r; sels[f.id].classList.remove('ok', 'falsch'); sels[f.id].classList.add(ok ? 'ok' : 'falsch'); });
      leeren(loesung);
      var richtig = cfg.felder.filter(function (f) { return sels[f.id].value === f.r; }).length;
      loesung.appendChild(rueckmeldung(richtig === cfg.felder.length, richtig + ' von ' + cfg.felder.length + ' Entscheidungen stimmen mit der Lösungsskizze überein.', 'Vergleichen Sie Ihre Begründungen mit der Skizze.'));
      loesung.appendChild(h('div', { class: 'kacheln' }, cfg.loesung.map(function (l) { return h('div', { class: 'kachel klein' }, h('p', { class: 'label', text: 'Lösungsskizze' }), h('h3', { text: l[0] }), h('p', { text: l[1] })); })));
      loesung.hidden = false;
    }
    knopf.addEventListener('click', function () { st.a.abg = 1; zeigeLoesung(); erledigt(id); });
    kopie.addEventListener('click', function () {
      var text = M.ticket + ', Basis\n\n' + cfg.felder.map(function (f, i) { return (i + 1) + '. ' + f.frage + '\nAntwort: ' + sels[f.id].value + '\nBegründung: ' + texte[f.id].value.trim(); }).join('\n\n');
      kopieren(text, kopie);
    });
    k.appendChild(h('div', { class: 'knopfreihe' }, knopf));
    k.appendChild(loesung);
    aktiv();
    if (st.a.abg) zeigeLoesung();
  };

  /* ---------------- Praxisauftrag Standard und Zusatz (Freitext) */
  RENDERER['auftrag-text'] = function (k, id, cfg, st) {
    if (!st.a.c) st.a.c = {};
    if (cfg.checkliste) {
      if (cfg.einleitung) k.appendChild(h('p', { text: cfg.einleitung }));
      var liste = h('div', { style: 'display:grid;gap:8px' });
      cfg.checkliste.forEach(function (c, i) {
        var cid = id + '-c' + i;
        var cb = h('input', { type: 'checkbox', id: cid });
        cb.checked = !!st.a.c[i];
        cb.addEventListener('change', function () { st.a.c[i] = cb.checked ? 1 : 0; speichern(); });
        liste.appendChild(h('div', { class: 'check' }, cb, h('label', { for: cid, text: c })));
      });
      k.appendChild(liste);
    }
    var tf = cfg.textfeld;
    var fid = id + '-' + tf.id;
    var t = h('textarea', { id: fid, maxlength: '2000', rows: '6' });
    t.value = st.a.t || '';
    var zaehler = h('span', { class: 'zaehler zahl' });
    var knopf = h('button', { type: 'button', class: 'btn', text: 'Fertig: Lösungsskizze anzeigen' });
    var kopie = h('button', { type: 'button', class: 'btn zwei', text: 'Kopieren' });
    var loesung = h('div', { class: 'kasten', hidden: true }, h('p', { class: 'label', text: 'Lösungsskizze' }), h('p', { text: cfg.loesung }));
    function aktiv() {
      var n = t.value.trim().length;
      zaehler.textContent = n + ' Zeichen' + (n < tf.min ? ' (mindestens ' + tf.min + ')' : '');
      knopf.disabled = n < tf.min;
    }
    t.addEventListener('input', function () { st.a.t = t.value; aktiv(); speichern(); });
    knopf.addEventListener('click', function () { st.a.zeig = 1; loesung.hidden = false; erledigt(id); });
    kopie.addEventListener('click', function () { kopieren(cfg.titel + '\n\n' + t.value.trim(), kopie); });
    k.appendChild(h('div', { class: 'feld' }, h('label', { for: fid, text: tf.label }), t, zaehler));
    k.appendChild(h('div', { class: 'knopfreihe' }, knopf));
    k.appendChild(loesung);
    aktiv();
    if (st.a.zeig) loesung.hidden = false;
  };

  /* ---------------- PortPanda-Auftrag */
  RENDERER.portpanda = function (k, id, cfg, st) {
    k.appendChild(h('ol', { class: 'liste' }, cfg.schritte.map(function (s) { return h('li', { text: s }); })));
    k.appendChild(h('p', { class: 'erklaerung', text: 'Menüs und Bezeichnungen in PortPanda können je nach Version abweichen.' }));
    var t = h('textarea', { id: id + '-beob', rows: '3', maxlength: '800' });
    t.value = st.a.t || '';
    t.addEventListener('input', function () { st.a.t = t.value; speichern(); });
    var cb = h('input', { type: 'checkbox', id: id + '-ok' });
    cb.checked = !!ia(id).d;
    var erwartet = h('div', { class: 'kasten', hidden: !ia(id).d }, h('p', { class: 'label', text: 'Erwartetes Ergebnis' }), h('p', { text: cfg.erwartet }));
    if (cb.checked) cb.disabled = true;
    cb.addEventListener('change', function () {
      if (cb.checked) { cb.disabled = true; erwartet.hidden = false; erledigt(id); }
    });
    k.appendChild(h('div', { class: 'feld' }, h('label', { for: id + '-beob', text: 'Ihre Beobachtung (ein bis zwei Sätze)' }), t));
    k.appendChild(h('div', { class: 'check' }, cb, h('label', { for: id + '-ok', text: 'Ich habe den PortPanda-Auftrag bearbeitet.' })));
    k.appendChild(erwartet);
  };

  /* ================================================================ Fragen (Mini-Check und Test) */
  var BUCHSTABEN = 'abcdefghij';

  function baueFrage(q, nr, seed, opts) {
    opts = opts || {};
    var zufall = rng(hash(q.id) + seed);
    var box = h('div', { class: 'frage', role: 'group', 'aria-labelledby': 'f-' + seed + '-' + q.id });
    var frageText = q.typ === 'tf' ? 'Stimmt diese Aussage? ' + q.frage : q.frage;
    box.appendChild(h('div', { class: 'frage-kopf' }, h('span', { class: 'frage-nr', text: nr }), h('p', { class: 'frage-text', id: 'f-' + seed + '-' + q.id, text: frageText })));
    var erkl = h('div', { class: 'erklaerung', hidden: true });
    var api = { q: q, el: box };
    var name = 'n-' + seed + '-' + q.id;
    var aenderung = opts.aenderung || function () {};

    if (q.typ === 'single' || q.typ === 'multi' || q.typ === 'tf') {
      var optionen = q.typ === 'tf' ? ['Stimmt', 'Stimmt nicht'] : q.opt;
      var reihen = q.typ === 'tf' ? [0, 1] : mische(bereich(optionen.length), zufall);
      var inputs = [];
      var liste = h('div', { class: 'optionen' });
      reihen.forEach(function (orig) {
        var iid = name + '-' + orig;
        var inp = h('input', { type: q.typ === 'multi' ? 'checkbox' : 'radio', name: name, id: iid, value: String(orig) });
        inp.addEventListener('change', function () { markiereGewaehlt(); aenderung(); });
        inputs.push(inp);
        liste.appendChild(h('label', { class: 'option', for: iid }, inp, h('span', { text: optionen[orig] })));
      });
      function markiereGewaehlt() { inputs.forEach(function (i) { i.parentNode.classList.toggle('gewaehlt', i.checked); }); }
      box.appendChild(liste);
      api.antwort = function () {
        var gew = inputs.filter(function (i) { return i.checked; }).map(function (i) { return Number(i.value); }).sort();
        if (q.typ === 'multi') return gew.length ? gew : null;
        if (!gew.length) return null;
        return q.typ === 'tf' ? gew[0] === 0 : gew[0];
      };
      api.setze = function (a) {
        if (a === null || a === undefined) return;
        inputs.forEach(function (i) {
          var v = Number(i.value);
          if (q.typ === 'multi') i.checked = a.indexOf(v) >= 0;
          else if (q.typ === 'tf') i.checked = (a === true && v === 0) || (a === false && v === 1);
          else i.checked = v === a;
        });
        markiereGewaehlt();
      };
      api.richtig = function () {
        var a = api.antwort();
        if (a === null) return false;
        if (q.typ === 'multi') return a.length === q.r.length && a.every(function (x, i) { return x === q.r.slice().sort()[i]; });
        return a === q.r;
      };
      api.markiere = function () {
        inputs.forEach(function (i) {
          var v = Number(i.value);
          var korrekt = q.typ === 'multi' ? q.r.indexOf(v) >= 0 : (q.typ === 'tf' ? (q.r ? v === 0 : v === 1) : v === q.r);
          i.parentNode.classList.remove('ok', 'falsch');
          if (korrekt) i.parentNode.classList.add('ok');
          else if (i.checked) i.parentNode.classList.add('falsch');
          i.disabled = true;
        });
      };
      api.freigeben = function () { inputs.forEach(function (i) { i.disabled = false; i.checked = false; i.parentNode.classList.remove('ok', 'falsch', 'gewaehlt'); }); };
      api.loesungText = function () {
        if (q.typ === 'tf') return q.r ? 'Die Aussage stimmt.' : 'Die Aussage stimmt nicht.';
        if (q.typ === 'multi') return 'Richtig: ' + q.r.map(function (i) { return q.opt[i]; }).join('; ') + '.';
        return 'Richtig: ' + q.opt[q.r] + '.';
      };
      api.scorm = function () {
        var a = api.antwort();
        if (q.typ === 'tf') return { type: 'true-false', response: a === null ? null : String(a), pattern: String(q.r) };
        var fmt = function (arr) { return arr.map(function (i) { return BUCHSTABEN.charAt(i); }).join('[,]'); };
        if (q.typ === 'multi') return { type: 'choice', response: a ? fmt(a) : null, pattern: fmt(q.r.slice().sort()) };
        return { type: 'choice', response: a === null ? null : fmt([a]), pattern: fmt([q.r]) };
      };
    } else if (q.typ === 'order') {
      var start = mische(bereich(q.items.length), zufall);
      if (start.every(function (x, i) { return x === i; })) start.reverse();
      var folge = start.slice();
      var beruehrt = false;
      var ol = h('ol', { class: 'reihe-liste' });
      function zeichneFolge() {
        leeren(ol);
        folge.forEach(function (orig, pos) {
          var hoch = h('button', { type: 'button', class: 'btn zwei klein', 'aria-label': q.items[orig] + ' nach oben', text: '↑', disabled: pos === 0, onclick: function () { tausche(pos, pos - 1); } });
          var runter = h('button', { type: 'button', class: 'btn zwei klein', 'aria-label': q.items[orig] + ' nach unten', text: '↓', disabled: pos === folge.length - 1, onclick: function () { tausche(pos, pos + 1); } });
          ol.appendChild(h('li', { class: 'reihe-eintrag' }, h('span', { class: 'pos', text: (pos + 1) + '.' }), h('span', { class: 'txt', text: q.items[orig] }), hoch, runter));
        });
      }
      function tausche(a, b) { var t = folge[a]; folge[a] = folge[b]; folge[b] = t; beruehrt = true; zeichneFolge(); var knopf = ol.querySelectorAll('button')[b * 2 + (b < a ? 0 : 1)]; if (knopf && !knopf.disabled) knopf.focus(); aenderung(); }
      box.appendChild(h('p', { class: 'erklaerung', text: 'Ordnen Sie mit den Pfeilen.' }));
      box.appendChild(ol);
      zeichneFolge();
      api.antwort = function () { return beruehrt ? folge.slice() : null; };
      api.setze = function (a) { if (a && a.length === folge.length) { folge = a.slice(); beruehrt = true; zeichneFolge(); } };
      api.richtig = function () { return folge.every(function (x, i) { return x === i; }) && beruehrt; };
      api.markiere = function () {
        $$('.reihe-eintrag', ol).forEach(function (li, pos) { li.style.borderColor = folge[pos] === pos ? 'var(--ok)' : 'var(--bad)'; });
        $$('button', ol).forEach(function (b) { b.disabled = true; });
      };
      api.freigeben = function () { folge = start.slice(); beruehrt = false; zeichneFolge(); };
      api.loesungText = function () { return 'Richtig: ' + q.items.join(', ') + '.'; };
      api.scorm = function () {
        var f = function (arr) { return arr.map(function (i) { return 's' + (i + 1); }).join('[,]'); };
        return { type: 'sequencing', response: beruehrt ? f(folge) : null, pattern: f(bereich(q.items.length)) };
      };
    } else if (q.typ === 'zuord') {
      var rechts = q.paare.map(function (p) { return p[1]; });
      var gemischt = mische(rechts, zufall);
      var sels = [];
      var tab = h('div', { class: 'zuord' });
      q.paare.forEach(function (p, i) {
        var sid = name + '-' + i;
        var s = h('select', { class: 'auswahl', id: sid }, h('option', { value: '', text: 'Bitte wählen' }), gemischt.map(function (r) { return h('option', { value: r, text: r }); }));
        s.addEventListener('change', aenderung);
        sels.push(s);
        tab.appendChild(h('div', { class: 'zuord-zeile' }, h('label', { for: sid, text: p[0] }), s));
      });
      box.appendChild(tab);
      api.antwort = function () { var w = sels.map(function (s) { return s.value; }); return w.some(function (x) { return x; }) ? w : null; };
      api.setze = function (a) { if (a) sels.forEach(function (s, i) { s.value = a[i] || ''; }); };
      api.richtig = function () { return sels.every(function (s, i) { return s.value === q.paare[i][1]; }); };
      api.markiere = function () { sels.forEach(function (s, i) { s.classList.remove('ok', 'falsch'); s.classList.add(s.value === q.paare[i][1] ? 'ok' : 'falsch'); s.disabled = true; }); };
      api.freigeben = function () { sels.forEach(function (s) { s.disabled = false; s.value = ''; s.classList.remove('ok', 'falsch'); }); };
      api.loesungText = function () { return 'Richtig: ' + q.paare.map(function (p) { return p[0] + ': ' + p[1]; }).join('; ') + '.'; };
      api.scorm = function () {
        var resp = [];
        sels.forEach(function (s, i) { var r = rechts.indexOf(s.value); if (r >= 0) resp.push('l' + (i + 1) + '[.]r' + (r + 1)); });
        return { type: 'matching', response: resp.length ? resp.join('[,]') : null, pattern: q.paare.map(function (_, i) { return 'l' + (i + 1) + '[.]r' + (i + 1); }).join('[,]') };
      };
    } else if (q.typ === 'num') {
      var nid = name + '-num';
      var inp = h('input', { type: 'text', inputmode: 'numeric', id: nid, autocomplete: 'off', 'aria-label': 'Antwort als Zahl' });
      inp.addEventListener('input', aenderung);
      box.appendChild(h('div', { class: 'num-feld' }, inp, q.einheit ? h('span', { text: q.einheit }) : null));
      api.antwort = function () { var v = String(inp.value).replace(/\s/g, ''); if (!/^\d+$/.test(v)) return null; return parseInt(v, 10); };
      api.setze = function (a) { if (a !== null && a !== undefined) inp.value = String(a); };
      api.richtig = function () { return api.antwort() === q.r; };
      api.markiere = function () { inp.style.borderColor = api.richtig() ? 'var(--ok)' : 'var(--bad)'; inp.disabled = true; };
      api.freigeben = function () { inp.disabled = false; inp.value = ''; inp.style.borderColor = ''; };
      api.loesungText = function () { return 'Richtig: ' + q.r + '.'; };
      api.scorm = function () { var a = api.antwort(); return { type: 'numeric', response: a === null ? null : String(a), pattern: q.r + '[:]' + q.r }; };
    }
    box.appendChild(erkl);
    api.zeigeErklaerung = function () {
      leeren(erkl);
      var ok = api.richtig();
      erkl.appendChild(rueckmeldung(ok, ok ? '✓ Richtig.' : '✗ Nicht richtig. ' + api.loesungText(), q.erk));
      erkl.hidden = false;
    };
    api.versteckeErklaerung = function () { erkl.hidden = true; };
    return api;
  }

  /* ================================================================ Mini-Check */
  function baueMinicheck(box, mcId) {
    var fragen = LFDATEN.MINICHECKS[mcId];
    box.className = 'box task';
    var status = h('span', { class: 'status', text: 'Pflicht' });
    box.appendChild(h('div', { class: 'task-head' }, h('span', { class: 'chip', text: 'Mini-Check' }), h('h3', { text: 'Haben Sie es verstanden?' }), status));
    box.appendChild(h('p', { class: 'uebung-auftrag', text: fragen.length + ' Fragen mit Erklärung. Für den Abschluss der Etappe zählt nur, dass Sie abgeben, nicht das Ergebnis.' }));
    var seed = S.seed + hash(mcId);
    var gespeichert = S.mc[mcId] || null;
    var entwurf = (S.ia['mc-' + mcId] && S.ia['mc-' + mcId].a) || {};
    var apis = fragen.map(function (q, i) {
      return baueFrage(q, zweistellig(i + 1), seed, { aenderung: function () { entwurf[q.id] = apis[i].antwort(); ia('mc-' + mcId).a = entwurf; aktiv(); speichern(); } });
    });
    var liste = h('div', { class: 'fragen' });
    apis.forEach(function (a) { liste.appendChild(a.el); });
    var abgeben = h('button', { type: 'button', class: 'btn', text: 'Abgeben und auswerten' });
    var nochmal = h('button', { type: 'button', class: 'btn zwei', text: 'Noch einmal bearbeiten', hidden: true });
    var ergebnis = h('div', { class: 'minicheck-ergebnis', 'aria-live': 'polite' });
    function aktiv() {
      var offen = apis.filter(function (a) { return a.antwort() === null; }).length;
      abgeben.disabled = offen > 0;
      abgeben.textContent = offen > 0 ? 'Abgeben (noch ' + offen + ' offen)' : 'Abgeben und auswerten';
    }
    function zeigeErgebnis(p) {
      apis.forEach(function (a) { a.markiere(); a.zeigeErklaerung(); });
      leeren(ergebnis);
      ergebnis.appendChild(h('span', { class: 'punkte', text: p + ' / ' + fragen.length }));
      ergebnis.appendChild(h('span', { text: p === fragen.length ? 'Alles richtig.' : (p >= fragen.length - 1 ? 'Fast alles richtig. Lesen Sie die Erklärung zur falschen Antwort.' : 'Lesen Sie die Erklärungen und wiederholen Sie die Etappe bei Bedarf.') }));
      abgeben.hidden = true; nochmal.hidden = false;
      status.textContent = '✓ abgegeben'; status.className = 'status status-erledigt';
    }
    abgeben.addEventListener('click', function () {
      var p = apis.filter(function (a) { return a.richtig(); }).length;
      var antworten = {};
      apis.forEach(function (a) { antworten[a.q.id] = a.antwort(); });
      S.mc[mcId] = { p: p, n: fragen.length, a: antworten };
      zeigeErgebnis(p);
      pruefeEtappen();
      speichern(true);
    });
    nochmal.addEventListener('click', function () {
      apis.forEach(function (a) { a.freigeben(); a.versteckeErklaerung(); });
      entwurf = {}; ia('mc-' + mcId).a = entwurf;
      leeren(ergebnis); abgeben.hidden = false; nochmal.hidden = true; aktiv();
    });
    box.appendChild(liste);
    box.appendChild(h('div', { class: 'knopfreihe' }, abgeben, nochmal));
    box.appendChild(ergebnis);
    if (gespeichert) {
      apis.forEach(function (a) { a.setze(gespeichert.a[a.q.id]); });
      zeigeErgebnis(gespeichert.p);
    } else {
      apis.forEach(function (a) { if (entwurf[a.q.id] !== undefined) a.setze(entwurf[a.q.id]); });
      aktiv();
    }
  }

  /* ================================================================ Abschlusstest */
  function ziehe(seed) {
    var z = rng(seed);
    var gruppen = {};
    LFDATEN.TESTPOOL.forEach(function (q) { (gruppen[q.e] = gruppen[q.e] || []).push(q); });
    var gewaehlt = [], rest = [];
    var jeGruppe = Math.max(1, Math.floor(M.testFragen / Object.keys(gruppen).length));
    Object.keys(gruppen).sort().forEach(function (e) {
      var g = mische(gruppen[e], z);
      gewaehlt = gewaehlt.concat(g.slice(0, jeGruppe));
      rest = rest.concat(g.slice(jeGruppe));
    });
    gewaehlt = gewaehlt.concat(mische(rest, z).slice(0, M.testFragen - gewaehlt.length));
    return mische(gewaehlt, z).map(function (q) { return q.id; });
  }
  function frageNach(id) { return LFDATEN.TESTPOOL.filter(function (q) { return q.id === id; })[0]; }

  function baueTest(bereichEl) {
    var wurzel = h('div', { style: 'display:grid;gap:20px' });
    bereichEl.appendChild(wurzel);

    function startSeite() {
      leeren(wurzel);
      var karte = h('div', { class: 'test-karte' });
      if (!vorTestAlleErledigt() && !S.u && !M.alleOffen) {
        var offen = ETAPPEN.filter(function (e) { return !e.test && !S.done[e.id]; }).map(function (e) { return e.nr + ' ' + e.titel; });
        karte.appendChild(h('p', { class: 'label', text: 'Noch gesperrt' }));
        karte.appendChild(h('p', { text: 'Der Test öffnet sich, wenn die Etappen 0 bis ' + ETAPPEN[ETAPPEN.length - 2].nr + ' abgeschlossen sind. Offen: ' + offen.join(', ') + '.' }));
        wurzel.appendChild(karte);
        return;
      }
      karte.appendChild(h('p', { class: 'label', text: 'So läuft der Test' }));
      karte.appendChild(h('ul', { class: 'liste' },
        h('li', { text: M.testFragen + ' Fragen aus allen Etappen, jede zählt einen Punkt.' }),
        h('li', { text: 'Bestanden ab ' + M.bestehen + ' %, also ab ' + Math.ceil(M.testFragen * M.bestehen / 100) + ' richtigen Antworten.' }),
        h('li', { text: 'Sie können zwischen den Fragen vor- und zurückblättern. Ihr Stand wird gespeichert.' }),
        h('li', { text: 'Beliebig viele Versuche. Jeder Versuch hat andere Fragen, der beste zählt.' })));
      if (S.t.n > 0) {
        var best = S.t.best;
        karte.appendChild(h('div', { class: 'ergebnis-gross' },
          h('span', { class: 'prozent', text: best + ' %' }),
          h('span', null, h('span', { class: best >= M.bestehen ? 'status-bestanden' : 'status-nicht', text: best >= M.bestehen ? '✓ Bestanden' : '✗ Noch nicht bestanden' }), h('br'), 'Bester Versuch von ' + S.t.n + (S.t.n === 1 ? ' Versuch' : ' Versuchen'))));
      }
      var knopfreihe = h('div', { class: 'knopfreihe' });
      if (S.t.lauf) knopfreihe.appendChild(h('button', { type: 'button', class: 'btn', text: 'Test fortsetzen', onclick: laufSeite }));
      else knopfreihe.appendChild(h('button', { type: 'button', class: 'btn', text: S.t.n > 0 ? 'Neuen Versuch starten' : 'Test starten', onclick: starte }));
      if (S.t.letzte && !S.t.lauf) knopfreihe.appendChild(h('button', { type: 'button', class: 'btn zwei', text: 'Letzten Versuch ansehen', onclick: function () { ergebnisSeite(S.t.letzte); } }));
      karte.appendChild(knopfreihe);
      wurzel.appendChild(karte);
    }

    function starte() {
      var seed = Math.floor(Math.random() * 1e9);
      S.t.lauf = { seed: seed, ids: ziehe(seed), a: {}, pos: 0 };
      speichern(true);
      laufSeite();
    }

    function laufSeite() {
      var lauf = S.t.lauf;
      leeren(wurzel);
      var karte = h('div', { class: 'test-karte' });
      var navi = h('div', { class: 'test-navi', role: 'navigation', 'aria-label': 'Fragen im Test' });
      var fragePlatz = h('div');
      var zurueck = h('button', { type: 'button', class: 'btn zwei', text: 'Zurück' });
      var weiter = h('button', { type: 'button', class: 'btn', text: 'Weiter' });
      var abgeben = h('button', { type: 'button', class: 'btn', text: 'Test abgeben' });
      var bestaetigung = h('div', { class: 'kasten', hidden: true });
      var kopf = h('p', { class: 'label zahl' });
      var aktuell = null;
      function zeige(pos) {
        lauf.pos = pos;
        var q = frageNach(lauf.ids[pos]);
        leeren(fragePlatz);
        aktuell = baueFrage(q, zweistellig(pos + 1), lauf.seed, { aenderung: function () { lauf.a[q.id] = aktuell.antwort(); naviZeichnen(); speichern(); } });
        if (lauf.a[q.id] !== undefined) aktuell.setze(lauf.a[q.id]);
        fragePlatz.appendChild(aktuell.el);
        kopf.textContent = 'Frage ' + (pos + 1) + ' von ' + lauf.ids.length;
        zurueck.disabled = pos === 0;
        weiter.hidden = pos === lauf.ids.length - 1;
        bestaetigung.hidden = true;
        naviZeichnen();
        speichern();
      }
      function naviZeichnen() {
        leeren(navi);
        lauf.ids.forEach(function (qid, i) {
          var beantwortet = lauf.a[qid] !== undefined && lauf.a[qid] !== null;
          navi.appendChild(h('button', { type: 'button', class: beantwortet ? 'beantwortet' : '', 'aria-current': i === lauf.pos ? 'true' : null, 'aria-label': 'Frage ' + (i + 1) + (beantwortet ? ', beantwortet' : ', offen'), text: String(i + 1), onclick: function () { zeige(i); } }));
        });
      }
      zurueck.addEventListener('click', function () { zeige(lauf.pos - 1); });
      weiter.addEventListener('click', function () { zeige(lauf.pos + 1); });
      abgeben.addEventListener('click', function () {
        var offen = lauf.ids.filter(function (qid) { return lauf.a[qid] === undefined || lauf.a[qid] === null; }).length;
        if (offen > 0) {
          leeren(bestaetigung);
          bestaetigung.appendChild(h('p', null, h('strong', { text: offen === 1 ? 'Eine Frage ist noch offen.' : offen + ' Fragen sind noch offen.' }), ' Offene Fragen zählen als falsch.'));
          bestaetigung.appendChild(h('div', { class: 'knopfreihe' }, h('button', { type: 'button', class: 'btn', text: 'Trotzdem abgeben', onclick: auswerten }), h('button', { type: 'button', class: 'btn zwei', text: 'Weiter bearbeiten', onclick: function () { bestaetigung.hidden = true; } })));
          bestaetigung.hidden = false;
        } else auswerten();
      });
      karte.appendChild(kopf);
      karte.appendChild(navi);
      karte.appendChild(fragePlatz);
      karte.appendChild(h('div', { class: 'knopfreihe' }, zurueck, weiter, abgeben));
      karte.appendChild(bestaetigung);
      wurzel.appendChild(karte);
      zeige(lauf.pos || 0);
    }

    function auswerten() {
      var lauf = S.t.lauf;
      var richtig = 0;
      var details = [];
      var interaktionen = [];
      lauf.ids.forEach(function (qid) {
        var q = frageNach(qid);
        var api = baueFrage(q, '', lauf.seed);
        if (lauf.a[qid] !== undefined) api.setze(lauf.a[qid]);
        var ok = api.richtig();
        if (ok) richtig++;
        details.push(ok ? 1 : 0);
        interaktionen.push({ q: q, api: api, ok: ok });
      });
      var prozent = Math.round(richtig / lauf.ids.length * 100);
      S.t.n += 1;
      S.t.best = S.t.best === null ? prozent : Math.max(S.t.best, prozent);
      S.t.hist.push({ nr: S.t.n, p: prozent, d: SCORM.zeitstempel() });
      S.t.letzte = { seed: lauf.seed, ids: lauf.ids, a: lauf.a, p: prozent, r: richtig, nr: S.t.n };
      S.t.lauf = null;
      if (S.t.n <= 10) schreibeInteraktionen(interaktionen, S.t.n);
      pruefeEtappen();
      speichern(true);
      ergebnisSeite(S.t.letzte);
      window.scrollTo(0, bereichEl.offsetTop - 20);
    }

    function ergebnisSeite(v) {
      leeren(wurzel);
      var bestanden = v.p >= M.bestehen;
      var karte = h('div', { class: 'test-karte', 'aria-live': 'polite' });
      karte.appendChild(h('p', { class: 'label', text: 'Ergebnis Versuch ' + v.nr }));
      karte.appendChild(h('div', { class: 'ergebnis-gross' },
        h('span', { class: 'prozent', text: v.p + ' %' }),
        h('span', null, h('span', { class: bestanden ? 'status-bestanden' : 'status-nicht', text: bestanden ? '✓ Bestanden' : '✗ Noch nicht bestanden' }), h('br'), v.r + ' von ' + v.ids.length + ' Fragen richtig. Bester Versuch: ' + S.t.best + ' %.')));
      karte.appendChild(h('p', { text: bestanden ? 'Glückwunsch. Sehen Sie sich die Erklärungen zu falsch beantworteten Fragen trotzdem an.' : 'Lesen Sie die Erklärungen unten, wiederholen Sie die passenden Etappen und starten Sie einen neuen Versuch.' }));
      karte.appendChild(h('div', { class: 'knopfreihe' }, h('button', { type: 'button', class: 'btn', text: 'Neuen Versuch starten', onclick: starte }), h('button', { type: 'button', class: 'btn zwei', text: 'Zur Übersicht', onclick: startSeite })));
      wurzel.appendChild(karte);
      var liste = h('div', { class: 'test-karte' }, h('p', { class: 'label', text: 'Ihre Antworten mit Erklärung' }));
      v.ids.forEach(function (qid, i) {
        var q = frageNach(qid);
        var api = baueFrage(q, zweistellig(i + 1), v.seed);
        if (v.a[qid] !== undefined) api.setze(v.a[qid]);
        api.markiere();
        api.zeigeErklaerung();
        liste.appendChild(api.el);
      });
      wurzel.appendChild(liste);
    }

    function schreibeInteraktionen(liste, versuch) {
      var start = parseInt(SCORM.get('cmi.interactions._count'), 10);
      if (isNaN(start)) start = 0;
      var zeit = SCORM.zeitstempel();
      liste.forEach(function (x, i) {
        var n = 'cmi.interactions.' + (start + i) + '.';
        var d = x.api.scorm();
        if (!SCORM.set(n + 'id', M.kennung + '_v' + versuch + '_' + x.q.id)) return;
        SCORM.set(n + 'type', d.type);
        SCORM.set(n + 'timestamp', zeit);
        SCORM.set(n + 'weighting', '1');
        SCORM.set(n + 'description', x.q.frage.replace(/[{}\[\]]/g, '').slice(0, 240));
        SCORM.set(n + 'correct_responses.0.pattern', d.pattern);
        if (d.response !== null) SCORM.set(n + 'learner_response', d.response);
        SCORM.set(n + 'result', x.ok ? 'correct' : 'incorrect');
      });
    }

    startSeite();
    bereichEl._neuZeichnen = startSeite;
  }

  /* ================================================================ IHK-Aufgabe */
  function baueIhk(bereichEl) {
    var A = LFDATEN.IHK;
    var st = S.ihk;
    var gesamt = A.teile.reduce(function (s, t) { return s + t.p; }, 0);
    var karte = h('div', { class: 'test-karte' });
    karte.appendChild(h('p', { class: 'label', text: 'Situation' }));
    karte.appendChild(h('p', { text: A.situation }));
    var felder = {}, ehBoxen = {}, punkte = {};
    A.teile.forEach(function (t) {
      var fid = 'ihk-' + t.id;
      var ta = h('textarea', { id: fid, rows: '5', maxlength: '1500' });
      ta.value = st.a[t.id] || '';
      ta.addEventListener('input', function () { st.a[t.id] = ta.value; aktiv(); speichern(); });
      felder[t.id] = ta;
      var sel = h('select', { class: 'auswahl', id: fid + '-p', style: 'max-width:200px' }, bereich(t.p + 1).map(function (n) { return h('option', { value: String(n), text: n + ' von ' + t.p + ' Punkten' }); }));
      sel.value = st.p[t.id] !== undefined ? String(st.p[t.id]) : '0';
      sel.addEventListener('change', function () { st.p[t.id] = Number(sel.value); summe(); speichern(); });
      punkte[t.id] = sel;
      var eh = h('div', { class: 'kasten', hidden: true },
        h('p', { class: 'label', text: 'Erwartungshorizont' }),
        h('ul', { class: 'liste' }, t.eh.map(function (z) { return h('li', { text: z }); })),
        h('div', { class: 'feld' }, h('label', { for: fid + '-p', text: 'Ihre Selbstbewertung' }), sel));
      ehBoxen[t.id] = eh;
      karte.appendChild(h('div', { class: 'feld' }, h('label', { for: fid, text: t.id + ') ' + t.frage + ' (' + t.p + ' Punkte)' }), ta));
      karte.appendChild(eh);
    });
    var knopf = h('button', { type: 'button', class: 'btn', text: 'Erwartungshorizont anzeigen' });
    var summenText = h('p', { class: 'zahl', 'aria-live': 'polite' });
    var kopie = h('button', { type: 'button', class: 'btn zwei', text: 'Kopieren' });
    function aktiv() { knopf.disabled = A.teile.some(function (t) { return felder[t.id].value.trim().length < 20; }); }
    function summe() {
      var s = A.teile.reduce(function (acc, t) { return acc + (st.p[t.id] || 0); }, 0);
      summenText.textContent = st.auf ? 'Ihre Selbsteinschätzung: ' + s + ' von ' + gesamt + ' Punkten.' : '';
    }
    function aufdecken() { A.teile.forEach(function (t) { ehBoxen[t.id].hidden = false; }); knopf.hidden = true; summe(); }
    knopf.addEventListener('click', function () { st.auf = true; aufdecken(); speichern(true); });
    kopie.addEventListener('click', function () { kopieren('IHK-Aufgabe ' + M.kuerzel + ' (Selbstkontrolle)\n\n' + A.teile.map(function (t) { return t.id + ') ' + t.frage + '\n' + felder[t.id].value.trim(); }).join('\n\n'), kopie); });
    karte.appendChild(h('p', { class: 'erklaerung', text: 'Schreiben Sie zu jedem Teil mindestens einen Satz, dann können Sie den Erwartungshorizont aufdecken.' }));
    karte.appendChild(h('div', { class: 'knopfreihe' }, knopf));
    karte.appendChild(summenText);
    bereichEl.appendChild(karte);
    aktiv();
    if (st.auf) aufdecken();
  }

  /* ================================================================ Sichern, Laden, PDF-Export */
  function datumHeute() { var d = new Date(); return zweistellig(d.getDate()) + '.' + zweistellig(d.getMonth() + 1) + '.' + d.getFullYear(); }
  function dateiName(endung) {
    var n = String(S.name || '').trim().replace(/[^A-Za-z0-9ÄÖÜäöüß_-]+/g, '_').replace(/^_+|_+$/g, '');
    var d = new Date();
    return M.kuerzel.replace(/[^A-Za-z0-9]+/g, '_') + '_Stand' + (n ? '_' + n : '') + '_' + d.getFullYear() + zweistellig(d.getMonth() + 1) + zweistellig(d.getDate()) + '.' + endung;
  }
  function herunterladen(inhalt, name, typ) {
    try {
      var blob = new Blob([inhalt], { type: typ });
      var url = URL.createObjectURL(blob);
      var a = h('a', { href: url, download: name });
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
      return true;
    } catch (e) { return false; }
  }

  function baueSichern() {
    var knopf = $('#sichern-knopf'), box = $('#sichern');
    if (!knopf || !box) return;
    knopf.addEventListener('click', function () {
      var offen = box.hidden;
      box.hidden = !offen;
      knopf.setAttribute('aria-expanded', offen ? 'true' : 'false');
    });
    var name = $('#sichern-name');
    name.value = S.name || '';
    name.addEventListener('input', function () { S.name = name.value.slice(0, 80); speichern(); });
    var meldung = $('#sichern-meldung');
    $('#sichern-datei').addEventListener('click', function () {
      speichern(true);
      var paket = { art: 'DAA-IBL-Stand', modul: M.kennung, titel: M.kuerzel + ' ' + M.titel, gespeichert: new Date().toISOString(), zustand: S };
      var ok = herunterladen(JSON.stringify(paket, null, 1), dateiName('json'), 'application/json');
      meldung.textContent = ok ? 'Die Datei wird heruntergeladen. Bewahren Sie sie gut auf, zum Beispiel in OneDrive.' : 'Das Herunterladen ist hier nicht möglich. Öffnen Sie das Modul als Datei im Browser.';
    });
    var eingabe = $('#sichern-laden');
    eingabe.addEventListener('change', function () {
      var f = eingabe.files && eingabe.files[0];
      if (!f) return;
      var leser = new FileReader();
      leser.onload = function () {
        var p = null;
        try { p = JSON.parse(String(leser.result)); } catch (e) { p = null; }
        if (!p || p.art !== 'DAA-IBL-Stand' || !p.zustand || p.zustand.v !== 1) { meldung.textContent = 'Diese Datei ist keine gespeicherte Stand-Datei eines IBL-Moduls.'; return; }
        if (p.modul !== M.kennung) { meldung.textContent = 'Diese Datei gehört zu einem anderen Modul (' + (p.titel || p.modul) + ').'; return; }
        S = p.zustand;
        var leer = neuerZustand();
        Object.keys(leer).forEach(function (k) { if (S[k] === undefined) S[k] = leer[k]; });
        speichern(true);
        meldung.textContent = 'Stand geladen. Die Seite wird neu aufgebaut.';
        setTimeout(function () { location.reload(); }, 600);
      };
      leser.readAsText(f);
      eingabe.value = '';
    });
    $('#sichern-pdf').addEventListener('click', function () {
      speichern(true);
      baueBericht();
      try { window.print(); meldung.textContent = 'Wählen Sie im Druckfenster als Ziel „Als PDF speichern“ (bzw. „Microsoft Print to PDF“).'; }
      catch (e) { meldung.textContent = 'Das Drucken ist hier nicht möglich. Öffnen Sie das Modul als Datei im Browser.'; }
    });
    window.addEventListener('beforeprint', baueBericht);
  }

  function baueBericht() {
    var b = $('#bericht');
    if (!b) return;
    leeren(b);
    var abschnitt = function (titel) { var s = h('section', { class: 'b-abschnitt' }, h('h2', { text: titel })); b.appendChild(s); return s; };
    var zeile = function (k, v) { return h('tr', null, h('th', { scope: 'row', text: k }), h('td', { text: v })); };
    b.appendChild(h('header', { class: 'b-kopf' },
      h('img', { src: $('.kopf .logo').getAttribute('src'), alt: 'DAA Logo', width: '80', height: '65' }),
      h('div', null, h('p', { class: 'b-eyebrow', text: 'Ergebnisbericht IBL' }), h('h1', { text: M.kuerzel + ' ' + M.titel }), h('p', { text: M.untertitel }))));
    b.appendChild(h('table', { class: 'b-tab' }, h('tbody', null,
      zeile('Name', String(S.name || '').trim() || '(nicht angegeben)'),
      zeile('Erstellt am', datumHeute()),
      zeile('Fortschritt', abgeschlossen() + ' von ' + (ETAPPEN.length - 1) + ' Etappen abgeschlossen'),
      zeile('Lernkontrolle', S.t.n > 0 ? 'Bester Versuch ' + S.t.best + ' % (' + (S.t.best >= M.bestehen ? 'bestanden' : 'noch nicht bestanden') + '), ' + S.t.n + (S.t.n === 1 ? ' Versuch' : ' Versuche') : 'noch nicht bearbeitet'))));
    var et = abschnitt('Etappen und Übungen');
    var tb = h('tbody');
    ETAPPEN.forEach(function (e) {
      var uebs = Object.keys(U).filter(function (id) { return id.indexOf(e.id + '-') === 0 && U[id].typ !== 'start'; });
      var teile = uebs.map(function (id) { return U[id].titel + ': ' + (ia(id).d ? 'erledigt' : 'offen'); });
      if (e.mc) teile.push('Mini-Check: ' + (S.mc[e.mc] ? S.mc[e.mc].p + ' von ' + S.mc[e.mc].n + ' richtig' : 'offen'));
      tb.appendChild(h('tr', null, h('th', { scope: 'row', text: e.nr + ' ' + e.titel }), h('td', { text: (S.done[e.id] ? 'abgeschlossen' : 'offen') + (teile.length ? ' · ' + teile.join(' · ') : '') })));
    });
    et.appendChild(h('table', { class: 'b-tab' }, tb));
    var texte = abschnitt('Ihre Ausarbeitungen');
    var leer = true;
    Object.keys(U).forEach(function (id) {
      var u = U[id], st = ia(id).a, inhalt = [];
      if (u.typ === 'auftrag-basis' && st.w) {
        u.felder.forEach(function (f, i) { if (st.w[f.id] || (st.t && st.t[f.id])) inhalt.push(h('div', { class: 'b-block' }, h('p', { class: 'b-frage', text: (i + 1) + '. ' + f.frage }), h('p', { text: 'Antwort: ' + (st.w[f.id] || '') }), h('p', { text: 'Begründung: ' + ((st.t && st.t[f.id]) || '') }))); });
      } else if (u.typ === 'werkstatt' && st.w) {
        u.anforderungen.forEach(function (a, ai) {
          var fe = a.felder.map(function (f, fi) { return h('p', { text: f.label + ': ' + (st.w[ai + '.' + fi] || '…') }); });
          var kopfText = (a.ph ? a.ph + ' zu ' + a.lh : a.lh) + ': ' + a.text;
          inhalt.push(h('div', { class: 'b-block' }, h('p', { class: 'b-frage', text: kopfText }), fe));
        });
      } else if (u.typ === 'auftrag-text' && st.t && st.t.trim()) {
        inhalt.push(h('div', { class: 'b-block' }, h('p', { class: 'b-text', text: st.t.trim() })));
      }
      if (inhalt.length) { leer = false; texte.appendChild(h('h3', { text: u.titel })); inhalt.forEach(function (x) { texte.appendChild(x); }); }
    });
    if (leer) texte.appendChild(h('p', { text: 'Noch keine eigenen Texte in den Aufträgen.' }));
    var I = LFDATEN.IHK;
    if (I && Object.keys(S.ihk.a || {}).some(function (k) { return String(S.ihk.a[k]).trim(); })) {
      var ihk = abschnitt('IHK-Aufgabe zur Selbstkontrolle');
      ihk.appendChild(h('p', { class: 'b-frage', text: I.situation }));
      I.teile.forEach(function (t) {
        ihk.appendChild(h('div', { class: 'b-block' }, h('p', { class: 'b-frage', text: t.id + ') ' + t.frage + ' (' + t.p + ' Punkte)' }), h('p', { class: 'b-text', text: String(S.ihk.a[t.id] || '').trim() || '(keine Antwort)' }),
          S.ihk.auf ? h('p', { text: 'Selbstbewertung: ' + (S.ihk.p[t.id] || 0) + ' von ' + t.p + ' Punkten' }) : null));
      });
    }
    b.appendChild(h('footer', { class: 'b-fuss', text: 'Deutsche Angestellten-Akademie · ' + ($('#fuss-seite') ? $('#fuss-seite').textContent : '') }));
  }

  /* ================================================================ Hilfe, Freigabe, Testansicht */
  function baueHilfe() {
    var knopf = $('#hilfe-knopf'), box = $('#hilfe');
    knopf.addEventListener('click', function () {
      var offen = box.hidden;
      box.hidden = !offen;
      knopf.setAttribute('aria-expanded', offen ? 'true' : 'false');
    });
    if (!$('#freigabe-knopf')) return;  // HTML-Fassung: alle Etappen offen, kein Code-Feld
    $('#freigabe-knopf').addEventListener('click', function () {
      var wert = String($('#freigabe-code').value || '').trim().toUpperCase();
      var meldung = $('#freigabe-meldung');
      if (wert === M.freigabeCode) {
        S.u = 1;
        zeichneNavigation();
        Object.keys(abschlussUpdater).forEach(function (k) { abschlussUpdater[k](); });
        if ($('#test-bereich')._neuZeichnen) $('#test-bereich')._neuZeichnen();
        speichern(true);
        meldung.textContent = 'Alle Etappen sind freigeschaltet.';
      } else if (wert === 'DEBUG') {
        $('#debug').hidden = false; baueDebugKnoepfe(); aktualisiereDebug();
        meldung.textContent = 'Testansicht eingeblendet.';
      } else meldung.textContent = 'Der Code ist nicht gültig.';
    });
  }

  function aktualisiereDebug() {
    var box = $('#debug');
    if (!box || box.hidden) return;
    var felder = ['cmi.entry', 'cmi.completion_status', 'cmi.success_status', 'cmi.score.raw', 'cmi.score.scaled', 'cmi.progress_measure', 'cmi.location', 'cmi.interactions._count'];
    var zeilen = ['Modus: ' + SCORM.modus() + (SCORM.modus() === 'lokal' && !SCORM.lokalSpeicherbar() ? ' (Browserspeicher nicht verfügbar, nur diese Sitzung)' : '')];
    felder.forEach(function (f) { zeilen.push(f + ' = ' + SCORM.get(f)); });
    var sd = SCORM.get('cmi.suspend_data');
    zeilen.push('cmi.suspend_data: ' + sd.length + ' von 64000 Zeichen');
    zeilen.push('');
    zeilen.push('Protokoll:');
    SCORM.protokoll().slice(-15).forEach(function (p) { zeilen.push(p.t + ' ' + p.art + ': ' + p.text); });
    zeilen.push('');
    zeilen.push('suspend_data:');
    zeilen.push(sd);
    $('#debug-werte').textContent = zeilen.join('\n');
  }

  var debugGebaut = false;
  function baueDebug() {
    var zeigen = /[?&]debug=1/.test(location.search);
    if (!zeigen) return;
    $('#debug').hidden = false;
    baueDebugKnoepfe();
  }
  function baueDebugKnoepfe() {
    if (debugGebaut) return;
    debugGebaut = true;
    $('#debug-aktualisieren').addEventListener('click', aktualisiereDebug);
    if (SCORM.modus() === 'lokal') {
      $('#debug-reset').hidden = false;
      $('#debug-reset').addEventListener('click', function () { $('#debug-reset-frage').hidden = false; });
      $('#debug-reset-nein').addEventListener('click', function () { $('#debug-reset-frage').hidden = true; });
      $('#debug-reset-ja').addEventListener('click', function () {
        beendet = true;
        SCORM.lokalZuruecksetzen();
        location.reload();
      });
    }
    aktualisiereDebug();
  }

  /* ================================================================ Start */
  var beendet = false;
  function beenden() {
    if (beendet) return;
    beendet = true;
    try { setzeWert('cmi.suspend_data', JSON.stringify(S)); setzeWert('cmi.location', S.cur); statusAbgleichen(); } catch (e) { /* weiter */ }
    SCORM.finish();
  }

  function start() {
    var modus = SCORM.init();
    $('#lms-hinweis').textContent = modus === 'lokal'
      ? (SCORM.lokalSpeicherbar() ? 'ohne Lernplattform · Fortschritt nur in diesem Browser' : 'ohne Lernplattform · Fortschritt nur in dieser Sitzung')
      : 'mit Lernplattform verbunden';
    S = ladeZustand();
    var status = SCORM.get('cmi.completion_status');
    if (!status || status === 'unknown' || status === 'not attempted') SCORM.set('cmi.completion_status', 'incomplete');

    // Lernpfad auf der Startseite (Dauer, keine Uhrzeiten)
    var route = $('#route');
    ETAPPEN.forEach(function (e) {
      if (e.id === 'e00') return;
      route.appendChild(h('li', null, h('span', { class: 'n', text: e.nr }), h('span', { text: e.route })));
    });
    $$('[data-tabs]').forEach(bauTabs);
    $$('[data-stepper]').forEach(bauStepper);
    $$('[data-flip]').forEach(bauFlip);
    $$('[data-video]').forEach(bauVideo);
    bauBegriffe();
    baueHilfe();
    baueSichern();

    pruefeEtappen();
    var i = etappeIndex(S.cur);
    if (i < 0 || !zugaenglich(i)) S.cur = 'e00';
    oeffneEtappe(S.cur, false);
    baueDebug();
    speichern(true);

    window.addEventListener('pagehide', beenden);
    window.addEventListener('beforeunload', beenden);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && !beendet) { setzeWert('cmi.suspend_data', JSON.stringify(S)); commitJetzt(); } });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
