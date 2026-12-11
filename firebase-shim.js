// Sustituye window.claude.use("db" | "assets" | "user") con Firebase.
// Acceso: contraseña compartida del equipo (cuenta de correo/contraseña) o Google del administrador.
(function () {
  var cfg = window.FIREBASE_CONFIG || {};
  firebase.initializeApp(cfg);
  var fs = firebase.firestore();
  var auth = firebase.auth();
  var admin = String(window.ADMIN_EMAIL || "").toLowerCase();
  var sharedEmail = String(window.SHARED_EMAIL || "").toLowerCase();
  var ready = new Promise(function (res) { var off = auth.onAuthStateChanged(function (u) { off(); res(u); }); });
  function isAdmin(u) { return !!(u && u.email && u.emailVerified !== false && u.email.toLowerCase() === admin); }
  var uid;
  try { uid = localStorage.getItem("answerlog-uid"); if (!uid) { uid = "u" + Math.random().toString(36).slice(2, 12); localStorage.setItem("answerlog-uid", uid); } } catch (e) { uid = "u" + Math.random().toString(36).slice(2, 12); }

  // Imagen -> data URL que cabe en un documento de Firestore (< ~900 KB)
  function toDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var sizes = [1600, 1200, 900, 600, 400, 256], i = 0;
        (function attempt() {
          if (i >= sizes.length) { URL.revokeObjectURL(url); return reject(new Error("La imagen es demasiado grande.")); }
          var m = sizes[i++], k = Math.min(1, m / Math.max(img.width, img.height));
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var tries = [];
          if (/png|gif/.test(file.type)) tries.push(["image/png"]);
          tries.push(["image/webp", 0.85], ["image/jpeg", 0.8]);
          for (var j = 0; j < tries.length; j++) {
            var d = c.toDataURL(tries[j][0], tries[j][1]);
            if (d.indexOf("data:" + tries[j][0]) === 0 && d.length < 900000) { URL.revokeObjectURL(url); return resolve(d); }
          }
          attempt();
        })();
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen.")); };
      img.src = url;
    });
  }

  // Pantalla de contraseña (se muestra si no hay sesión)
  var gateShown = false;
  function showGate() {
    if (gateShown) return; gateShown = true;
    function build() {
      var C = "#B29270", B = "#745F48";
      var o = document.createElement("div");
      o.style.cssText = "position:fixed;top:0;left:0;right:0;bottom:0;z-index:100;background:#000;display:flex;align-items:center;justify-content:center;font-family:Helvetica,Arial,sans-serif;color:" + C;
      var f = document.createElement("form");
      f.style.cssText = "display:flex;flex-direction:column;gap:10px;width:min(300px,86vw)";
      var h = document.createElement("div"); h.textContent = "Answer log"; h.style.cssText = "font-size:1.2rem;text-align:center";
      var i = document.createElement("input");
      i.type = "password"; i.placeholder = "Contraseña"; i.autocomplete = "current-password"; i.setAttribute("aria-label", "Contraseña");
      i.style.cssText = "background:#13100D;color:" + C + ";border:1px solid " + B + ";border-radius:5px;padding:9px;font-size:1rem";
      var b = document.createElement("button"); b.type = "submit"; b.textContent = "Entrar";
      b.style.cssText = "background:#13100D;color:" + C + ";border:1px solid " + B + ";border-radius:5px;padding:9px;font-size:1rem;cursor:pointer";
      var m = document.createElement("div"); m.setAttribute("role", "status"); m.style.cssText = "min-height:1.2em;font-size:.85rem;text-align:center;color:#d9886b";
      var g = document.createElement("button"); g.type = "button"; g.textContent = "Admin";
      g.style.cssText = "background:none;border:0;color:" + B + ";font-size:.75rem;cursor:pointer;opacity:.8";
      f.appendChild(h); f.appendChild(i); f.appendChild(b); f.appendChild(m); f.appendChild(g); o.appendChild(f);
      document.body.appendChild(o);
      i.focus();
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!i.value) return;
        b.disabled = true; m.textContent = "";
        auth.signInWithEmailAndPassword(sharedEmail, i.value)
          .then(function () { location.reload(); })
          .catch(function (er) {
            b.disabled = false;
            var c = er && er.code || "";
            m.textContent = c === "auth/too-many-requests" ? "Demasiados intentos. Espera un momento." :
              /invalid-credential|wrong-password|invalid-login|user-not-found|invalid-email/.test(c) ? "Contraseña incorrecta." :
              (er && er.message) || "No se pudo entrar.";
          });
      });
      g.addEventListener("click", function () {
        auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
          .then(function () { location.reload(); })
          .catch(function (er) { m.textContent = (er && er.message) || "No se pudo iniciar sesión."; });
      });
    }
    if (document.body) build(); else window.addEventListener("DOMContentLoaded", build);
  }

  window.claude = {
    use: function (name) {
      return ready.then(function (u) {
        if (!u) { showGate(); return new Promise(function () {}); }
        if (name === "user") return {
          can: function () { return Promise.resolve(isAdmin(u)); },
          canEdit: function () { return Promise.resolve(isAdmin(u)); },
          id: function () { return Promise.resolve(isAdmin(u) ? u.uid : uid); }
        };
        if (name === "db") return fs;
        if (name === "assets") return { upload: function (f) { return toDataUrl(f).then(function (d) { return { id: d }; }); } };
        throw new Error("Capacidad desconocida: " + name);
      });
    }
  };

  // Botón discreto de administrador (arriba a la derecha)
  window.addEventListener("DOMContentLoaded", function () {
    var b = document.createElement("button");
    b.type = "button";
    b.style.cssText = "position:fixed;top:calc(6px + env(safe-area-inset-top,0px));right:8px;z-index:50;background:none;color:#745F48;border:0;font:0.7rem Helvetica,Arial,sans-serif;cursor:pointer;opacity:.7";
    ready.then(function (u) {
      b.textContent = isAdmin(u) ? "Admin · salir" : "Admin";
      b.onclick = function () {
        (isAdmin(u) ? auth.signOut() : auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()))
          .then(function () { location.reload(); })
          .catch(function (e) { alert(e && e.message ? e.message : "No se pudo iniciar sesión."); });
      };
    });
    document.body.appendChild(b);
  });
})();
