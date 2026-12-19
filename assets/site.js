/* SmartFlow — comportements communs : menu mobile et formulaire de contact. */
(function () {
  'use strict';
  var d = document;

  /* Menu mobile : simple panneau dépliable sous l'en-tête */
  var btn = d.querySelector('.top__menu'), nav = d.getElementById('nav');
  if (btn && nav) {
    var label = btn.querySelector('span');
    var set = function (open) {
      nav.classList.toggle('is-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (label) label.textContent = open ? 'Fermer' : 'Menu';
    };
    btn.addEventListener('click', function () { set(!nav.classList.contains('is-open')); });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) { set(false); btn.focus(); }
    });
  }

  /* Formulaire de contact : validation lisible, envoi sans quitter la page.
     Sans JavaScript, le formulaire s'envoie normalement vers Formspree. */
  var form = d.getElementById('contact-form');
  if (!form) return;
  form.setAttribute('novalidate', '');
  var status = d.getElementById('form-status');
  var submit = form.querySelector('[type="submit"]');
  var fields = [].slice.call(form.querySelectorAll('[required]'));

  function problem(el) {
    var v = el.value.trim();
    if (!v) return el.dataset.missing || 'Ce champ est obligatoire.';
    if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Cette adresse e-mail semble incomplète (exemple : nom@mairie.fr).';
    return '';
  }

  function check(el) {
    var msg = problem(el), err = d.getElementById(el.id + '-error');
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    if (err) { err.textContent = msg; err.classList.toggle('is-on', !!msg); }
    return !msg;
  }

  function say(text, bad) {
    status.textContent = text;
    status.classList.add('is-on');
    status.classList.toggle('status--bad', !!bad);
  }

  fields.forEach(function (el) {
    el.addEventListener('blur', function () { if (el.value.trim() || el.hasAttribute('aria-invalid')) check(el); });
    el.addEventListener('input', function () { if (el.hasAttribute('aria-invalid')) check(el); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var bad = fields.filter(function (el) { return !check(el); });
    if (bad.length) {
      say(bad.length === 1 ? 'Un champ est à corriger avant l\u2019envoi.' : bad.length + ' champs sont à corriger avant l\u2019envoi.', true);
      bad[0].focus();
      return;
    }
    var text = submit.textContent;
    submit.disabled = true; submit.textContent = 'Envoi en cours…';
    status.classList.remove('is-on');
    fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function () {
        var done = d.getElementById('form-done');
        form.hidden = true;
        done.hidden = false;
        done.focus();
      })
      .catch(function () {
        submit.disabled = false; submit.textContent = text;
        say('Le message n\u2019est pas parti. Vérifiez votre connexion puis réessayez, ou écrivez-nous directement par e-mail (adresses ci-contre).', true);
      });
  });
})();
