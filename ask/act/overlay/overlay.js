(function () {
  'use strict';
  var glow = document.getElementById('glow'), ptr = document.getElementById('ptr'), chip = document.getElementById('chip'), rip = document.getElementById('rip');
  var pos = null, tChip = null, tLand = null;
  var TIP_X = 3, TIP_Y = 2;     // the pointer's tip inside its 26x32 box

  function place(x, y) { ptr.style.left = (x - TIP_X) + 'px'; ptr.style.top = (y - TIP_Y) + 'px'; }
  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

  window.equipOv.on('ov:glow', function (p) {
    glow.classList.toggle('on', !!p.on);
    if (p.on && p.from && !pos) { pos = p.from; ptr.classList.add('nt'); place(pos.x, pos.y); void ptr.offsetWidth; ptr.classList.remove('nt'); }
  });

  window.equipOv.on('ov:point', function (p) {
    clearTimeout(tChip); clearTimeout(tLand);
    chip.classList.remove('on');
    if (!pos) { pos = { x: p.x, y: p.y - 80 }; ptr.classList.add('nt'); place(pos.x, pos.y); void ptr.offsetWidth; ptr.classList.remove('nt'); }
    ptr.classList.add('on');
    chip.textContent = p.label || '';
    chip.classList.toggle('flip', p.x > window.innerWidth - 220);
    chip.classList.toggle('up', p.y > window.innerHeight - 90);
    place(p.x, p.y); pos = { x: p.x, y: p.y };
    tLand = setTimeout(function () { replay(ptr, 'land'); }, 700);                    // squash on arrival
    tChip = setTimeout(function () { if (p.label) chip.classList.add('on'); }, 760);  // label follows the pointer
    rip.style.left = p.x + 'px'; rip.style.top = p.y + 'px';
  });

  window.equipOv.on('ov:pulse', function () { replay(ptr, 'press'); replay(rip, 'go'); });

  window.equipOv.on('ov:clear', function () {
    clearTimeout(tChip); clearTimeout(tLand);
    glow.classList.remove('on'); chip.classList.remove('on'); ptr.classList.remove('on'); pos = null;
  });
})();
