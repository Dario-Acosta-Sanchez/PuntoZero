/*
 * El armario: el burro gira con el scroll y, al quedar de frente,
 * cada prenda lleva a su sección.
 *
 * - 72 fotogramas WebP (frames/000.webp … 071.webp) pintados en un canvas
 *   según el avance del scroll dentro de .escena.
 * - El último fotograma es el plano frontal: solo entonces se activan las
 *   zonas clicables del SVG (en píxeles de ese fotograma, 1280×720).
 */
(function () {
  'use strict';

  var TOTAL = 72;
  var ANCHO = 1280;
  var ALTO = 720;
  var FIN_GIRO = 0.82;        // a este avance ya se ve el último fotograma; el resto es pausa
  var MIN_VISIBLE = 0.48;     // en móvil se ve al menos esta fracción del ancho (el burro entero)
  var CENTRO_X = 0.505;       // centro horizontal del burro en el fotograma
  var CENTRO_Y = 0.55;        // si sobra alto, se recorta más techo que suelo

  var cabecera = document.querySelector('.cabecera');
  var escena = document.querySelector('.escena');
  var fijo = document.querySelector('.escena__fijo');
  var lienzo = document.getElementById('lienzo');
  var canvas = document.getElementById('fotogramas');
  var ctx = canvas.getContext('2d');
  var hueco = document.getElementById('foco-hueco');
  var etiqueta = document.getElementById('etiqueta');
  var etiquetaNombre = etiqueta.querySelector('.etiqueta__nombre');
  var etiquetaSeccion = etiqueta.querySelector('.etiqueta__seccion');
  var prendas = Array.prototype.slice.call(document.querySelectorAll('.prenda'));

  var imagenes = new Array(TOTAL);
  var pintado = -1;
  var objetivo = 0;
  var alFrente = null;
  var pendiente = false;

  function ruta(i) {
    return 'frames/' + ('00' + i).slice(-3) + '.webp';
  }

  /* ---------- Carga: primero el inicial y el final, luego se va rellenando ---------- */

  function cargar(i) {
    return new Promise(function (resolver) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        var listo = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
        listo.then(function () { imagenes[i] = img; resolver(); });
      };
      img.onerror = function () { resolver(); };
      img.src = ruta(i);
    });
  }

  var orden = [0, TOTAL - 1];
  [16, 8, 4, 2, 1].forEach(function (paso) {
    for (var i = 0; i < TOTAL; i += paso) {
      if (orden.indexOf(i) < 0) orden.push(i);
    }
  });

  var cursor = 0;
  function siguiente() {
    if (cursor >= orden.length) return;
    var i = orden[cursor++];
    cargar(i).then(function () {
      pedirPintado();
      siguiente();
    });
  }
  for (var k = 0; k < 6; k++) siguiente();

  /* ---------- Encaje de la imagen en la pantalla ---------- */

  function encajar() {
    var vw = fijo.clientWidth;
    var vh = fijo.clientHeight;
    var escala = Math.min(Math.max(vw / ANCHO, vh / ALTO), vw / (ANCHO * MIN_VISIBLE));
    var w = ANCHO * escala;
    var h = ALTO * escala;

    var x = Math.min(0, Math.max(vw - w, vw / 2 - CENTRO_X * w));
    var y = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, vh / 2 - CENTRO_Y * h));

    lienzo.style.width = w + 'px';
    lienzo.style.height = h + 'px';
    lienzo.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    lienzo.classList.toggle('recorte-alto', h < vh - 1);
  }

  /* ---------- Scroll → fotograma ---------- */

  function avance() {
    var recorrido = escena.offsetHeight - fijo.offsetHeight;
    if (recorrido <= 0) return 1;
    var p = -escena.getBoundingClientRect().top / recorrido;
    return p < 0 ? 0 : (p > 1 ? 1 : p);
  }

  function masCercano(i) {
    if (imagenes[i]) return i;
    for (var d = 1; d < TOTAL; d++) {
      if (i - d >= 0 && imagenes[i - d]) return i - d;
      if (i + d < TOTAL && imagenes[i + d]) return i + d;
    }
    return -1;
  }

  function pintar() {
    pendiente = false;
    var p = avance();
    var giro = Math.min(1, p / FIN_GIRO);
    objetivo = Math.round(giro * (TOTAL - 1));

    escena.style.setProperty('--intro', Math.max(0, 1 - p / 0.16).toFixed(3));
    cabecera.classList.toggle('solida', escena.getBoundingClientRect().bottom < cabecera.offsetHeight);

    var i = masCercano(objetivo);
    if (i >= 0 && i !== pintado) {
      ctx.drawImage(imagenes[i], 0, 0, ANCHO, ALTO);
      pintado = i;
    }

    activar(objetivo === TOTAL - 1 && pintado === TOTAL - 1);
  }

  function pedirPintado() {
    if (!pendiente) {
      pendiente = true;
      requestAnimationFrame(pintar);
    }
  }

  /* ---------- Prendas clicables ---------- */

  function activar(si) {
    if (si === alFrente) return;
    alFrente = si;
    escena.classList.toggle('al-frente', si);
    prendas.forEach(function (a) {
      if (si) a.removeAttribute('tabindex');
      else a.setAttribute('tabindex', '-1');
    });
    if (!si) soltar();
  }

  function enfocar(a) {
    if (!alFrente) return;
    hueco.setAttribute('points', a.querySelector('polygon').getAttribute('points'));
    etiquetaNombre.textContent = a.getAttribute('data-nombre');
    etiquetaSeccion.textContent = a.getAttribute('data-seccion');
    etiqueta.style.left = (a.getAttribute('data-x') / ANCHO * 100) + '%';
    etiqueta.style.top = (a.getAttribute('data-y') / ALTO * 100) + '%';
    lienzo.classList.add('enfocado');
  }

  function soltar() {
    lienzo.classList.remove('enfocado');
  }

  prendas.forEach(function (a) {
    a.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'touch') enfocar(a);
    });
    a.addEventListener('pointerleave', soltar);
    a.addEventListener('focus', function () { enfocar(a); });
    a.addEventListener('blur', soltar);
    a.addEventListener('click', soltar);
  });

  /* ---------- Arranque ---------- */

  /* Si se entra con #seccion en la URL, el salto ocurre antes de que carguen
     las fuentes y el texto cambia de alto: se recoloca una vez cargadas. */
  if (location.hash.length > 1 && document.fonts && document.fonts.ready) {
    var inicio = Date.now();
    document.fonts.ready.then(function () {
      var destino = document.getElementById(location.hash.slice(1));
      if (destino && Date.now() - inicio < 2000) destino.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
  }

  encajar();
  pintar();
  window.addEventListener('scroll', pedirPintado, { passive: true });
  window.addEventListener('resize', function () { encajar(); pedirPintado(); });
})();
