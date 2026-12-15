// The original contour, split where the LCD can change parts independently.
const hull = new Path2D('M5 43 Q18 46 31 44 Q48 46 59 42 L54 49 Q38 54 15 50 Z');
const rig = new Path2D('M23 45 L24 14 M40 44 L42 9 M23 21 Q20 31 10 39 Q17 38 24 40 M26 23 Q34 29 38 36 Q34 39 27 38 M36 19 Q43 22 51 18 Q48 25 53 30 Q44 29 36 32 Q40 26 36 19 Z M36 33 Q44 36 54 32 Q51 38 55 42');
const smallFlag = new Path2D('M24 14 L34 16 L24 19');
const pennants = [
  new Path2D('M42 9 L51 8 L42 14'),
  new Path2D('M42 9 L52 11 L42 14'),
  new Path2D('M42 9 L51 14 L42 14')
];
const water = new Path2D('M7 54 Q12 52 17 55 Q21 56 26 54 M34 56 Q41 52 47 55 Q52 56 57 53');
const waterTrace = new Path2D('M9 54 L14 54');
const poses = [
  { at: 0, tilt: 0, lift: 0, wave: 0, flag: 1 },
  { at: 850, tilt: -1, lift: 0, wave: 1, flag: 1 },
  { at: 1030, tilt: -1, lift: 0, wave: 1, flag: 0 },
  { at: 1820, tilt: 0, lift: 0, wave: 0, flag: 0 },
  { at: 2000, tilt: 0, lift: 0, wave: 0, flag: 1 },
  { at: 2860, tilt: 1, lift: -1, wave: -1, flag: 1 },
  { at: 3040, tilt: 1, lift: -1, wave: -1, flag: 2 },
  { at: 3950, tilt: 0, lift: 0, wave: 1, flag: 2 },
  { at: 4130, tilt: 0, lift: 0, wave: 1, flag: 1 },
  { at: 5100, tilt: -1, lift: 0, wave: 0, flag: 1 },
  { at: 5280, tilt: -1, lift: 0, wave: 0, flag: 0 },
  { at: 6020, tilt: 0, lift: 0, wave: 0, flag: 1 }
];
const entry = [0, 110, 220, 340, 460, 590, 730, 820];
const exit = [0, 110, 220, 330, 440, 560];

function frameAt(elapsed, duration, still) {
  if (still) return { pose: 0, reveal: 7, clear: -1 };
  return {
    pose: poses.findLastIndex(({ at }) => elapsed >= 820 + at),
    reveal: entry.findLastIndex(at => elapsed >= at),
    clear: exit.findLastIndex(at => elapsed >= duration - 640 + at)
  };
}

function paintScene(ctx, size, frame, whole) {
  const { tilt, lift, wave, flag } = poses[Math.max(0, frame.pose)];
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 64, size / 64);
  ctx.lineWidth = Math.max(1.65, 63 / size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function moveShip() {
    ctx.translate(32, 45 + lift * 64 / size);
    ctx.rotate(tilt * Math.PI / 67);
    ctx.translate(-32, -45);
  }

  ctx.save();
  if (whole) moveShip();
  else ctx.translate(wave * 64 / size, 0);
  if (frame.clear < 5) ctx.stroke(frame.reveal === 0 || frame.clear === 4 ? waterTrace : water);
  ctx.restore();

  moveShip();
  if (frame.reveal >= 2 && frame.clear < 4) ctx.stroke(hull);

  if (frame.reveal >= 3 && frame.clear < 3) {
    // A stepped front climbs the rigging as the rows of cells illuminate.
    const top = Math.max([32, 25, 18, 8, 0][frame.reveal - 3], [17, 25, 35][frame.clear] ?? 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(0, top + 4);
    ctx.lineTo(14, top + 2);
    ctx.lineTo(31, top + 5);
    ctx.lineTo(47, top);
    ctx.lineTo(64, top + 3);
    ctx.lineTo(64, 64);
    ctx.closePath();
    ctx.clip();
    ctx.stroke(rig);
    ctx.restore();
  }

  if (frame.reveal === 7 && frame.clear < 0) {
    ctx.stroke(smallFlag);
    ctx.stroke(pennants[whole ? 1 : flag]);
  }
  ctx.restore();
}

export function createSailboatFrames(canvas, whole) {
  const grid = document.createElement('canvas');
  const raster = grid.getContext('2d', { willReadFrequently: true });
  const output = canvas.getContext('2d');
  let lastFrame;

  return (elapsed, duration, still) => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pitch = parseFloat(getComputedStyle(canvas).getPropertyValue('--pixel-size'));
    if (!width || !height || !pitch) return;
    const size = Math.floor(Math.min(width * .88, height * .94, 132) / pitch);
    if (!size) return;
    const frame = frameAt(elapsed, duration, still);
    const scale = devicePixelRatio;
    const key = [width, height, pitch, scale, ...Object.values(frame)].join('/');
    if (key === lastFrame) return;
    lastFrame = key;

    if (grid.width !== size) grid.width = grid.height = size;
    paintScene(raster, size, frame, whole);
    const { data } = raster.getImageData(0, 0, size, size);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    output.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    output.fillStyle = '#ffda8a';
    const left = Math.floor((width / pitch - size) / 2) * pitch;
    const top = Math.floor((height / pitch - size) / 2) * pitch;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[(y * size + x) * 4 + 3] >= 75) {
          output.fillRect(left + x * pitch, top + y * pitch, pitch, pitch);
        }
      }
    }
  };
}
