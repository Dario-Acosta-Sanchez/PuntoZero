/*
 * El armario
 *
 * 1. Al entrar, el burro gira solo y despacio (72 fotogramas WebP pintados en
 *    canvas, fundiendo cada uno con el siguiente para que el giro lento no dé
 *    saltos). Al quedar de frente se activan las prendas clicables.
 * 2. Scroll magnético: suave con Lenis en escritorio, y al soltar la rueda se
 *    asienta en la pantalla más cercana. En táctil, scroll nativo con
 *    scroll-snap de proximidad.
 * 3. Bucle infinito: la página termina con una copia de la escena del burro;
 *    al llegar a ella se vuelve al principio sin que se note, y el burro gira
 *    otra vez.
 */
(function () {
  'use strict';

  var TOTAL = 72;
  var ANCHO = 1280;            // coordenadas de las zonas clicables
  var ALTO = 720;
  var DURACION = 6000;         // ms que tarda el giro
  var ESPERA = 600;            // pausa en el plano inicial antes de girar
  var MIN_VISIBLE = 0.48;      // en móvil se ve al menos esta fracción del ancho (el burro entero)
  var CENTRO_X = 0.505;        // centro horizontal del burro en el fotograma
  var CENTRO_Y = 0.55;         // si sobra alto, se recorta más techo que suelo

  var reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tactil = window.matchMedia('(hover: none), (pointer: coarse)').matches;

  var raiz = document.documentElement;
  var cuerpo = document.body;
  var cabecera = document.querySelector('.cabecera');
  var heroe = document.getElementById('arriba');
  var eco = document.querySelector('.escena--eco');
  var escenas = [heroe, eco];
  var lienzos = escenas.map(function (s) { return s.querySelector('.escena__lienzo'); });
  var canvases = escenas.map(function (s) { return s.querySelector('.escena__canvas'); });
  var ctxs = canvases.map(function (c) { return c.getContext('2d'); });
  var barras = escenas.map(function (s) { return s.querySelector('.carga'); });
  var secciones = Array.prototype.slice.call(document.querySelectorAll('.seccion'));
  var enlacesIndice = Array.prototype.slice.call(document.querySelectorAll('.indice a'));
  var prendas = Array.prototype.slice.call(heroe.querySelectorAll('.prenda'));
  var hueco = document.getElementById('foco-hueco');
  var etiqueta = document.getElementById('etiqueta');
  var etiquetaNombre = etiqueta.querySelector('.etiqueta__nombre');
  var etiquetaSeccion = etiqueta.querySelector('.etiqueta__seccion');

  var lenis = null;
  var navegando = false;       // scroll lanzado por un enlace: no reinicia el giro

  /* =========================================================
     Encaje de la imagen en la pantalla
     ========================================================= */

  var escalaActual = 1;

  function encajar() {
    var vw = heroe.clientWidth;
    var vh = heroe.clientHeight;
    var escala = Math.min(Math.max(vw / ANCHO, vh / ALTO), vw / (ANCHO * MIN_VISIBLE));
    var w = ANCHO * escala;
    var h = ALTO * escala;
    var x = Math.min(0, Math.max(vw - w, vw / 2 - CENTRO_X * w));
    var y = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, vh / 2 - CENTRO_Y * h));
    escalaActual = escala;

    lienzos.forEach(function (l) {
      l.style.width = w + 'px';
      l.style.height = h + 'px';
      l.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
      l.classList.toggle('recorte-alto', h < vh - 1);
    });
  }

  encajar();

  /* =========================================================
     Fotogramas: se elige la resolución según lo que se ve
     ========================================================= */

  var anchoMostrado = ANCHO * escalaActual * Math.min(window.devicePixelRatio || 1, 1.5);
  var JUEGO = anchoMostrado > 1500 ? 1920 : 1280;
  var JW = JUEGO;
  var JH = Math.round(JUEGO * 9 / 16);
  canvases.forEach(function (c) { c.width = JW; c.height = JH; });

  var imagenes = new Array(TOTAL);
  var cargadas = 0;
  var listo = false;

  function ruta(i) {
    return 'frames/' + JUEGO + '/' + ('00' + i).slice(-3) + '.webp';
  }

  function cargar(i) {
    return new Promise(function (resolver) {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        var d = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
        d.then(function () { imagenes[i] = img; resolver(); });
      };
      img.onerror = function () { resolver(); };
      img.src = ruta(i);
    });
  }

  var orden = [0, TOTAL - 1];
  for (var n = 1; n < TOTAL - 1; n++) orden.push(n);
  var cursor = 0;

  function siguiente() {
    if (cursor >= orden.length) return;
    var i = orden[cursor++];
    cargar(i).then(function () {
      cargadas++;
      barras.forEach(function (b) { b.style.setProperty('--carga', (cargadas / TOTAL).toFixed(3)); });
      if (i === 0) pintar();
      if (cargadas === TOTAL) prepararse();
      siguiente();
    });
  }
  for (var k = 0; k < 6; k++) siguiente();

  // Si la conexión es lenta, no se espera eternamente: se gira con lo que haya.
  setTimeout(function () { if (cargadas >= TOTAL / 2) prepararse(); }, 9000);
  setTimeout(prepararse, 15000);

  function prepararse() {
    if (listo) return;
    listo = true;
    cuerpo.classList.add('cargado');
    if (visible.heroe >= 0.5 || visible.eco >= 0.5) girar();
  }

  /* =========================================================
     Pintado: el fotograma actual fundido con el siguiente
     ========================================================= */

  var pos = 0;                 // posición en fotogramas, con decimales
  var ecoVisible = false;

  function masCercano(i) {
    if (imagenes[i]) return i;
    for (var d = 1; d < TOTAL; d++) {
      if (i - d >= 0 && imagenes[i - d]) return i - d;
      if (i + d < TOTAL && imagenes[i + d]) return i + d;
    }
    return -1;
  }

  function dibujar(ctx) {
    var i = Math.floor(pos);
    var f = pos - i;
    var a = masCercano(i);
    if (a < 0) return;
    ctx.globalAlpha = 1;
    ctx.drawImage(imagenes[a], 0, 0, JW, JH);
    if (a === i && f > 0.01 && i + 1 < TOTAL && imagenes[i + 1]) {
      ctx.globalAlpha = f;
      ctx.drawImage(imagenes[i + 1], 0, 0, JW, JH);
      ctx.globalAlpha = 1;
    }
  }

  function pintar() {
    dibujar(ctxs[0]);
    if (ecoVisible) dibujar(ctxs[1]);
  }

  /* =========================================================
     El giro
     ========================================================= */

  var estado = 'pendiente';    // 'pendiente' → 'girando' → 'frente'
  var inicio = 0;

  function suave(t) {          // seno: arranca y aterriza despacio
    return (1 - Math.cos(Math.PI * t)) / 2;
  }

  function fijarEstado(e) {
    estado = e;
    cuerpo.classList.toggle('girando', e === 'girando');
    cuerpo.classList.toggle('al-frente', e === 'frente');
    prendas.forEach(function (a) {
      if (e === 'frente') a.removeAttribute('tabindex');
      else a.setAttribute('tabindex', '-1');
    });
    if (e !== 'frente') soltar();
  }

  function girar() {
    if (estado !== 'pendiente' || !listo) return;
    if (reducido) {
      pos = TOTAL - 1;
      pintar();
      fijarEstado('frente');
      return;
    }
    fijarEstado('girando');
    inicio = performance.now() + ESPERA;
    requestAnimationFrame(paso);
  }

  function paso(ahora) {
    var t = (ahora - inicio) / DURACION;
    if (t >= 1) {
      pos = TOTAL - 1;
      pintar();
      fijarEstado('frente');
      return;
    }
    pos = suave(Math.max(0, t)) * (TOTAL - 1);
    pintar();
    requestAnimationFrame(paso);
  }

  function reiniciar() {
    if (estado !== 'frente' || reducido) return;
    pos = 0;
    fijarEstado('pendiente');
    pintar();
  }

  fijarEstado('pendiente');

  /* Cuándo gira: al entrar, y cada vez que el bucle vuelve a traer el burro. */
  var visible = { heroe: 0, eco: 0 };

  var observador = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (en) {
      var r = en.isIntersecting ? en.intersectionRatio : 0;
      if (en.target === eco) {
        visible.eco = r;
        ecoVisible = en.isIntersecting;
        // Entra por abajo (se viene del final de la página): se prepara otro giro.
        if (en.isIntersecting && r < 0.5 && en.boundingClientRect.top > 0 && visible.heroe === 0 && !navegando) reiniciar();
        if (ecoVisible) dibujar(ctxs[1]);
      } else {
        visible.heroe = r;
      }
    });
    if (visible.heroe >= 0.5 || visible.eco >= 0.5) girar();
  }, { threshold: [0, 0.02, 0.5, 1] });

  observador.observe(heroe);
  observador.observe(eco);

  /* =========================================================
     Prendas clicables
     ========================================================= */

  function enfocar(a) {
    if (estado !== 'frente') return;
    hueco.setAttribute('points', a.querySelector('polygon').getAttribute('points'));
    etiquetaNombre.textContent = a.getAttribute('data-nombre');
    etiquetaSeccion.textContent = a.getAttribute('data-seccion');
    etiqueta.style.left = (a.getAttribute('data-x') / ANCHO * 100) + '%';
    etiqueta.style.top = (a.getAttribute('data-y') / ALTO * 100) + '%';
    lienzos[0].classList.add('enfocado');
  }

  function soltar() {
    lienzos[0].classList.remove('enfocado');
  }

  prendas.forEach(function (a) {
    a.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') enfocar(a); });
    a.addEventListener('pointerleave', soltar);
    a.addEventListener('focus', function () { enfocar(a); });
    a.addEventListener('blur', soltar);
    a.addEventListener('click', soltar);
  });

  /* =========================================================
     Scroll: suave, magnético e infinito
     ========================================================= */

  var puntos = [];

  function calcularPuntos() {
    var vh = window.innerHeight;
    puntos = [0];
    secciones.forEach(function (s) {
      puntos.push(s.offsetTop);
      // En secciones más altas que la pantalla, también se asienta al final.
      if (s.offsetHeight > vh + 4) puntos.push(s.offsetTop + s.offsetHeight - vh);
    });
    puntos.push(eco.offsetTop);
  }

  var easeIman = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeViaje = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  function iniciarLenis() {
    if (tactil || typeof window.Lenis !== 'function') return false;
    lenis = new window.Lenis({
      lerp: 0.075,
      wheelMultiplier: 0.85,
      smoothWheel: true,
      infinite: true
    });
    function bucle(t) { lenis.raf(t); requestAnimationFrame(bucle); }
    requestAnimationFrame(bucle);

    // El imán: al soltar la rueda, se asienta en la pantalla más cercana.
    var reposo;
    // Basta un empujón (un 10 % de pantalla) para pasar a la pantalla siguiente o
    // anterior; si se baja mucho de golpe, se asienta en la más cercana.
    var reposo = null;
    var origen = 0;
    window.addEventListener('wheel', function () {
      if (reposo === null) origen = lenis.animatedScroll;
      clearTimeout(reposo);
      reposo = setTimeout(function () {
        reposo = null;
        iman(origen);
      }, 160);
    }, { passive: true });

    function iman(desde) {
      var lim = lenis.limit;
      if (!lim) return;
      var mod = function (v) { return ((v % lim) + lim) % lim; };
      var circ = function (a, b) { var d = Math.abs(a - b); return Math.min(d, lim - d); };
      var lista = puntos.filter(function (p) { return p < lim - 1; }).sort(function (a, b) { return a - b; });
      var cercano = function (y) {
        var mejor = 0;
        lista.forEach(function (p, i) { if (circ(y, p) < circ(y, lista[mejor])) mejor = i; });
        return mejor;
      };
      var y = mod(lenis.targetScroll);
      var delta = lenis.targetScroll - desde;
      var i = cercano(y);
      var i0 = cercano(mod(desde));
      if (i === i0 && Math.abs(delta) > window.innerHeight * 0.1) {
        i = (i0 + (delta > 0 ? 1 : -1) + lista.length) % lista.length;
      }
      var destino = lista[i];
      if (circ(y, destino) < 1) return;
      lenis.scrollTo(destino, { duration: 1.4, easing: easeIman });
    }

    lenis.on('scroll', alHacerScroll);
    return true;
  }

  // Sin Lenis (táctil, o si no carga): bucle a mano al llegar a la copia del final.
  function bucleNativo() {
    var y = window.scrollY;
    var tope = eco.offsetTop;
    if (y >= tope - 0.5) window.scrollTo({ top: y - tope, behavior: 'instant' });
  }

  /* Enlaces internos (índice, prendas, «Volver al armario»): viaje lento. */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute('href').slice(1);
    var destino = id ? document.getElementById(id) : null;
    if (!destino) return;
    e.preventDefault();
    navegando = true;
    var y = destino === heroe ? 0 : destino.offsetTop;
    if (lenis) {
      lenis.scrollTo(y, {
        duration: 1.8,
        easing: easeViaje,
        onComplete: function () { navegando = false; }
      });
    } else {
      window.scrollTo({ top: y, behavior: reducido ? 'instant' : 'smooth' });
      setTimeout(function () { navegando = false; }, 1500);
    }
    if (a.classList.contains('prenda') && document.activeElement === a) a.blur();
  });

  /* Cabecera y sección activa */
  function alHacerScroll() {
    if (!lenis) bucleNativo();
    var medio = cabecera.offsetHeight / 2;
    var h = heroe.getBoundingClientRect();
    var c = eco.getBoundingClientRect();
    var sobreEscena = (h.top <= medio && h.bottom > medio) || (c.top <= medio && c.bottom > medio);
    cabecera.classList.toggle('solida', !sobreEscena);

    var centro = window.innerHeight / 2;
    var actual = null;
    secciones.forEach(function (s) {
      var r = s.getBoundingClientRect();
      if (r.top <= centro && r.bottom > centro) actual = s.id;
    });
    enlacesIndice.forEach(function (a) {
      if (a.getAttribute('href') === '#' + actual) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }

  /* =========================================================
     Arranque
     ========================================================= */

  function arrancar() {
    if (!iniciarLenis()) raiz.classList.add('nativo');
    calcularPuntos();
    window.addEventListener('scroll', function () { if (!lenis) alHacerScroll(); }, { passive: true });
    alHacerScroll();

    // Entrada con #seccion en la URL: se coloca cuando las fuentes ya han cargado.
    var id = location.hash.slice(1);
    var destino = id && document.getElementById(id);
    if (destino && destino !== heroe) {
      var colocar = function () {
        var y = destino.offsetTop;
        if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
        else window.scrollTo({ top: y, behavior: 'instant' });
      };
      colocar();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { calcularPuntos(); colocar(); });
    }
  }

  window.addEventListener('resize', function () {
    encajar();
    pintar();
    calcularPuntos();
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(calcularPuntos);

  // Lenis llega con defer justo antes que este archivo.
  arrancar();
})();
