/* Pure time-based canvas scene transitions matching animation kit style. */
(function (root) {
  'use strict';

  function applyTransition(type, c, W, H, k, drawPrev, drawNext) {
    const cl = Math.min(1, Math.max(0, k));
    if (cl >= 1 || !drawPrev) {
      drawNext();
      return;
    }
    if (cl <= 0) {
      drawPrev();
      return;
    }
    const maxR = Math.hypot(W / 2, H / 2) + 40;
    drawPrev();
    c.save();
    c.beginPath();
    if (type === 'wipe_left') {
      const x = W * (1 - cl);
      c.rect(x, 0, W - x, H);
    } else if (type === 'wipe_up') {
      const y = H * (1 - cl);
      c.rect(0, y, W, H - y);
    } else if (type === 'split_curtain') {
      const hw = (W / 2) * cl;
      c.rect(W / 2 - hw, 0, hw * 2, H);
    } else if (type === 'diamond') {
      const d = maxR * 1.45 * cl;
      c.moveTo(W / 2, H / 2 - d);
      c.lineTo(W / 2 + d, H / 2);
      c.lineTo(W / 2, H / 2 + d);
      c.lineTo(W / 2 - d, H / 2);
      c.closePath();
    } else {
      // Default: circleIris from original scene.html
      c.arc(W / 2, H / 2, maxR * cl, 0, Math.PI * 2);
    }
    c.clip();
    drawNext();
    c.restore();
  }

  root.PP_TRANSITIONS = {
    applyTransition,
    TYPES: ['circle_iris', 'wipe_left', 'wipe_up', 'split_curtain', 'diamond']
  };
})(window);
