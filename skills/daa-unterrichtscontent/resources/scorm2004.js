/*
 * SCORM 2004 (4th Edition) Laufzeit-Wrapper für ein einzelnes SCO.
 * Sucht API_1484_11 in den Eltern-Fenstern und im Opener (Standard-Suchalgorithmus).
 * Ohne Lernplattform: lokaler Testmodus, Werte im Browser (localStorage) gespeichert.
 *
 * Nutzung:
 *   SCORM.init()            -> 'lms' oder 'lokal'
 *   SCORM.get('cmi.entry')  -> String
 *   SCORM.set(el, wert)     -> true/false
 *   SCORM.commit()          -> true/false
 *   SCORM.finish()          -> setzt cmi.exit und cmi.session_time, ruft Terminate
 */
(function (global) {
  'use strict';

  var LOKAL_SCHLUESSEL = '__DAA_MODUL_STORAGE_KEY__';
  var api = null;
  var modus = null;          // 'lms' | 'lokal'
  var aktiv = false;         // nach Initialize, vor Terminate
  var beendet = false;
  var startZeit = Date.now();
  var protokoll = [];        // Debug-Protokoll

  function log(art, text) {
    protokoll.push({ t: new Date().toLocaleTimeString('de-DE'), art: art, text: text });
    if (protokoll.length > 200) protokoll.shift();
  }

  /* ---------- API-Suche ---------- */
  function sucheIn(win) {
    var versuche = 0;
    try {
      while (win && !win.API_1484_11 && win.parent && win.parent !== win && versuche < 10) {
        versuche++;
        win = win.parent;
      }
      return (win && win.API_1484_11) ? win.API_1484_11 : null;
    } catch (e) {
      return null; // fremder Ursprung
    }
  }

  function findeAPI() {
    var gefunden = sucheIn(global);
    if (!gefunden) {
      try { if (global.opener) gefunden = sucheIn(global.opener); } catch (e) { /* fremder Ursprung */ }
    }
    if (!gefunden) {
      try { if (global.top && global.top.opener) gefunden = sucheIn(global.top.opener); } catch (e2) { /* fremder Ursprung */ }
    }
    return gefunden;
  }

  /* ---------- Lokaler Testmodus: kleine Nachbildung der Laufzeitumgebung ---------- */
  function LokaleAPI() {
    var daten = {};
    var fehler = '0';
    var speicherbar = true;

    function laden() {
      try {
        var roh = global.localStorage.getItem(LOKAL_SCHLUESSEL);
        if (roh) daten = JSON.parse(roh) || {};
      } catch (e) {
        speicherbar = false;
        daten = {};
      }
    }
    function sichern() {
      if (!speicherbar) return;
      try { global.localStorage.setItem(LOKAL_SCHLUESSEL, JSON.stringify(daten)); } catch (e) { speicherbar = false; }
    }

    this.Initialize = function () {
      laden();
      if (!daten['cmi.completion_status']) {
        daten['cmi.entry'] = 'ab-initio';
        daten['cmi.completion_status'] = 'unknown';
        daten['cmi.success_status'] = 'unknown';
        daten['cmi.interactions._count'] = '0';
        daten['cmi.learner_name'] = 'Testperson';
        daten['cmi.learner_id'] = 'lokal';
      } else {
        daten['cmi.entry'] = 'resume';
      }
      fehler = '0';
      return 'true';
    };
    this.GetValue = function (el) {
      fehler = '0';
      if (el === 'cmi.interactions._count') return daten[el] || '0';
      if (Object.prototype.hasOwnProperty.call(daten, el)) return String(daten[el]);
      fehler = '403'; // Wert nicht initialisiert
      return '';
    };
    this.SetValue = function (el, wert) {
      fehler = '0';
      var m = /^cmi\.interactions\.(\d+)\.id$/.exec(el);
      if (m) {
        var n = parseInt(m[1], 10);
        var anzahl = parseInt(daten['cmi.interactions._count'] || '0', 10);
        if (n > anzahl) { fehler = '351'; return 'false'; }
        if (n === anzahl) daten['cmi.interactions._count'] = String(anzahl + 1);
      }
      daten[el] = String(wert);
      return 'true';
    };
    this.Commit = function () { sichern(); fehler = '0'; return 'true'; };
    this.Terminate = function () { sichern(); fehler = '0'; return 'true'; };
    this.GetLastError = function () { return fehler; };
    this.GetErrorString = function (c) { return 'Lokaler Testmodus, Fehler ' + c; };
    this.GetDiagnostic = function (c) { return String(c || ''); };
    this.zuruecksetzen = function () {
      daten = {};
      try { global.localStorage.removeItem(LOKAL_SCHLUESSEL); } catch (e) { /* nichts */ }
    };
    this.alleWerte = function () { return daten; };
    this.speicherbar = function () { return speicherbar; };
  }

  /* ---------- Hilfen ---------- */
  function letzterFehler() {
    if (!api) return '0';
    try { return String(api.GetLastError()); } catch (e) { return '101'; }
  }
  function fehlerText(code) {
    try { return api.GetErrorString(code) + (api.GetDiagnostic(code) ? ' (' + api.GetDiagnostic(code) + ')' : ''); } catch (e) { return 'Fehler ' + code; }
  }

  function zeitDauer(ms) {
    // ISO 8601 Zeitdauer für cmi.session_time, z. B. PT1H5M30S
    var s = Math.max(0, Math.round(ms / 1000));
    var h = Math.floor(s / 3600); s -= h * 3600;
    var m = Math.floor(s / 60); s -= m * 60;
    return 'PT' + h + 'H' + m + 'M' + s + 'S';
  }

  function zeitstempel(d) {
    // SCORM time (second,10,0) ohne Zeitzone: YYYY-MM-DDThh:mm:ss
    d = d || new Date();
    function z(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
  }

  /* ---------- Öffentliche Schnittstelle ---------- */
  var SCORM = {
    init: function () {
      if (aktiv) return modus;
      api = findeAPI();
      modus = api ? 'lms' : 'lokal';
      if (!api) api = new LokaleAPI();
      var ok = false;
      try { ok = String(api.Initialize('')) === 'true'; } catch (e) { ok = false; }
      if (!ok) {
        var code = letzterFehler();
        log('fehler', 'Initialize fehlgeschlagen: ' + fehlerText(code));
        if (modus === 'lms') {
          // Rückfall auf den lokalen Modus, damit das Modul benutzbar bleibt
          api = new LokaleAPI();
          modus = 'lokal';
          api.Initialize('');
        }
      }
      aktiv = true;
      startZeit = Date.now();
      log('info', 'Initialize im Modus ' + modus);
      return modus;
    },

    get: function (el) {
      if (!aktiv) return '';
      var w = '';
      try { w = api.GetValue(el); } catch (e) { log('fehler', 'GetValue ' + el + ': ' + e.message); return ''; }
      var code = letzterFehler();
      if (code !== '0' && code !== '403') log('fehler', 'GetValue ' + el + ': ' + fehlerText(code));
      return w == null ? '' : String(w);
    },

    set: function (el, wert) {
      if (!aktiv || beendet) return false;
      var ok = false;
      try { ok = String(api.SetValue(el, String(wert))) === 'true'; } catch (e) { log('fehler', 'SetValue ' + el + ': ' + e.message); return false; }
      if (!ok) log('fehler', 'SetValue ' + el + ' = ' + String(wert).slice(0, 80) + ': ' + fehlerText(letzterFehler()));
      return ok;
    },

    commit: function () {
      if (!aktiv || beendet) return false;
      var ok = false;
      try { ok = String(api.Commit('')) === 'true'; } catch (e) { ok = false; }
      if (!ok) log('fehler', 'Commit: ' + fehlerText(letzterFehler()));
      return ok;
    },

    finish: function () {
      if (!aktiv || beendet) return;
      SCORM.set('cmi.session_time', zeitDauer(Date.now() - startZeit));
      SCORM.set('cmi.exit', 'suspend');
      SCORM.commit();
      try { api.Terminate(''); } catch (e) { /* Fenster wird geschlossen */ }
      beendet = true;
      aktiv = false;
      log('info', 'Terminate');
    },

    modus: function () { return modus; },
    aktiv: function () { return aktiv; },
    protokoll: function () { return protokoll.slice(); },
    zeitstempel: zeitstempel,
    sitzungsdauer: function () { return zeitDauer(Date.now() - startZeit); },

    /* nur im lokalen Testmodus */
    lokalAlle: function () { return (modus === 'lokal' && api.alleWerte) ? api.alleWerte() : null; },
    lokalSpeicherbar: function () { return modus === 'lokal' && api.speicherbar ? api.speicherbar() : true; },
    lokalZuruecksetzen: function () { if (modus === 'lokal' && api.zuruecksetzen) api.zuruecksetzen(); }
  };

  global.SCORM = SCORM;
})(window);
