const config = {
  // 坐标均为比例，互动区相对背景，其余布局相对互动区。
  room: { left: 291 / 1672, top: 67 / 941, width: 1357 / 1672, height: 847 / 941 },
  character: { left: .34, top: .16, width: .32 },
  props: {
    food: { label: '草莓蛋糕', left: .72, top: .69, width: .12 },
    cookie: { label: '饼干', left: .84, top: .72, width: .08 },
    rose: { label: '玫瑰花', left: .84, top: .47, width: .09 },
  },
  // 头部与投喂命中区相对待机图画布（含透明边缘）。
  head: { x: .50, y: .28, rx: .39, ry: .22 },
  feedFace: { x: .50, y: .43, rx: .57, ry: .27 },
  petDistance: .014,
  petReleaseMs: 360,
  chewMs: 2000,
  chewBites: 5,
  bellyMs: 2000,
  dialogueMs: 340,
  lines: {
    welcome: '你终于来了呜喵~',
    pet: '喜欢呜喵...',
    feed: 'Yummy！',
    rose: '来到了玫瑰仙境呜喵~',
  },
  blinkIntervalMs: 1500,
  breathMs: 3800,
  petFrameMs: 400,
  squash: [1.04, .95],
  heartMs: [1850, 2450],
  heartScale: [1.5, 2],
  heartWidth: .035,
  roseReach: { x: .50, y: .51, rx: .47, ry: .49 },
  roseIntervalMs: 245,
  roseMs: [1550, 2150],
  roseWidth: .055,
  roseScale: [1.5, 2],
  roseRegion: [-.75, 1.75, .50, 1],
  blinkClosedMs: 135,
  handWidth: .072,
  handHotspot: [.25, .20],
  gestureGrabMargin: .018,
  touch: {
    grabMargin: 12,
    roseHome: { left: .84, top: .52 },
    head: { x: .50, y: .28, rx: .49, ry: .29 },
    feedFace: { x: .50, y: .43, rx: .67, ry: .34 },
    roseReach: { x: .50, y: .51, rx: .55, ry: .53 },
  },
  // 摄像头摸头容差和位移阈值，分别以角色画布、互动区宽度为基准。
  gesturePet: {
    area: { x: .50, y: .28, rx: .48, ry: .27 },
    minHorizontalTravel: .008,
    releaseMs: 450,
  },
  returnMs: 260,
  assets: {
    background: 'assets/background/background.png',
    idle: 'assets/character/idle.png',
    food: 'assets/food/cake.png',
    cookie: 'assets/food/cookie.png',
    rose: 'assets/toy/rose.png',
    heart: 'assets/effects/heart.png',
    bubble: 'assets/dialogue/bubble.png',
    tiltLeft: 'assets/character/tilt-left.png',
    tiltRight: 'assets/character/tilt-right.png',
    openHand: 'assets/hand/open.png',
    petHand: 'assets/hand/petting.png',
    pinchHand: 'assets/hand/pinch.png',
    pet: 'assets/character/pet.png',
    blink: 'assets/character/blink.png',
    expect: 'assets/character/expect.png',
    chew: 'assets/character/chew.png',
    puff: 'assets/character/puff.png',
    belly: 'assets/character/belly.png',
  },
};
const stage = document.querySelector('#stage');
const view = document.querySelector('#pet-view');
const cameraToggle = document.querySelector('#camera-toggle');
const cameraStatus = document.querySelector('#camera-status');
const cameraPreview = document.querySelector('#camera-preview');
const cameraPreviewToggle = document.querySelector('#camera-preview-toggle');
const cameraCanvas = document.querySelector('#camera-preview-canvas');

function setPreviewExpanded(expanded) {
  cameraCanvas.hidden = !expanded;
  cameraPreviewToggle.setAttribute('aria-expanded', String(expanded));
  cameraPreviewToggle.textContent = expanded ? '收起镜头' : '展开镜头';
}
cameraPreviewToggle.addEventListener('click', () => setPreviewExpanded(cameraCanvas.hidden));
const room = document.querySelector('#room');
const setup = document.querySelector('#setup');
const character = document.querySelector('#character');
const sprite = document.querySelector('#sprite');
const effects = document.querySelector('#effects');
const props = [...room.querySelectorAll('.prop')];
const hand = document.querySelector('#hand');
const dialogue = document.querySelector('#dialogue');
const faces = ['idle', 'blink', 'expect', 'chew', 'puff', 'belly', 'pet', 'tiltLeft', 'tiltRight'];
const hands = ['openHand', 'petHand', 'pinchHand'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const required = ['background', 'idle', 'food'];
const githubPages = location.hostname.endsWith('.github.io');
// 左右偏头图齐全时，旧版单张被摸表情仅作为本地预览回退。
const requiredOnPages = Object.keys(config.assets).filter(key => key !== 'pet');
let images, drag, lastHeadX, headTravel = 0, petTimer, feeding = false, blinkTimer, pointer;
let petLoop, petPulse, petSide = 0, roseLoop, roseAttachment;
const returnMotions = new WeakMap();
const messages = [];
let leavingMessage;
let cameraSession;
const gesturePointer = -1;
const mobile = matchMedia('(max-width: 600px) and (orientation: portrait) and (pointer: coarse)');
const mobileHud = document.querySelector('#mobile-hud');
const mobileModes = document.querySelector('#mobile-modes');
const mobileGestureMode = document.querySelector('#mobile-gesture-mode');
const mobileTouchMode = document.querySelector('#mobile-touch-mode');
const help = document.querySelector('#mobile-help');
const guide = document.querySelector('#mobile-guide');
const gestureGuide = document.querySelector('#gesture-guide');
const touchGuide = document.querySelector('#touch-guide');
const guideKey = 'zaizai-mobile-guide-seen';
let touchPointer, guideSeen = false;
function pointingMode() { return mobile.matches ? '触屏' : '鼠标'; }

function gestureModeLabel() {
  return mobile.matches ? '手势模式' : '手势模式 · 四指并拢内扣，捏合抓取';
}
function syncModeControls() {
  const gestureActive = !!cameraSession?.active;
  mobileGestureMode.setAttribute('aria-pressed', String(gestureActive));
  mobileGestureMode.disabled = !!cameraSession && !gestureActive;
  mobileTouchMode.setAttribute('aria-pressed', String(!gestureActive));
  gestureGuide.hidden = !gestureActive;
  touchGuide.hidden = gestureActive;
}
function closeGuide() {
  guide.hidden = true;
  help.setAttribute('aria-expanded', 'false');
}
function syncMobileLayout() {
  const enabled = mobile.matches;
  mobileHud.hidden = mobileModes.hidden = help.hidden = !enabled;
  if (enabled) stage.append(cameraPreview);
  else {
    if (touchPointer !== undefined) finishTouch({ pointerId: touchPointer }, false);
    closeGuide();
    room.insertBefore(cameraPreview, hand);
  }
  if (images?.rose && !roseAttachment && drag?.prop.id !== 'rose') layout(document.querySelector('#rose'), roseHome());
  cameraToggle.textContent = cameraSession ? `切回${pointingMode()}` : '开启摄像头';
  if (cameraSession?.active) cameraStatus.textContent = gestureModeLabel();
  else if (!cameraSession && /^(鼠标|触屏)模式$/.test(cameraStatus.textContent)) {
    cameraStatus.textContent = `${pointingMode()}模式`;
  }
  syncModeControls();
}
function sizeGuide() {
  const bottom = Math.ceil(view.getBoundingClientRect().bottom + 8);
  guide.style.setProperty('--guide-top', `${bottom}px`);
}
function openGuide() {
  if (!mobile.matches || !guide.hidden) return;
  sizeGuide();
  syncModeControls();
  guide.hidden = false;
  help.setAttribute('aria-expanded', 'true');
}
function offerGuide() {
  if (!mobile.matches || guideSeen) return;
  try { if (localStorage.getItem(guideKey)) return; } catch { /* 浏览器可能禁用存储。 */ }
  guideSeen = true;
  try { localStorage.setItem(guideKey, '1'); } catch { /* 当前页面内仍只自动提示一次。 */ }
  openGuide();
}
help.addEventListener('click', openGuide);
document.querySelector('#mobile-guide-close').addEventListener('click', closeGuide);
mobileGestureMode.addEventListener('click', startCamera);
mobileTouchMode.addEventListener('click', () => { if (cameraSession) useMouse(); });
window.addEventListener('resize', () => { if (!guide.hidden) sizeGuide(); });
mobile.addEventListener('change', syncMobileLayout);
syncMobileLayout();

function layout(element, values) {
  for (const [key, value] of Object.entries(values)) element.style[key] = `${value * 100}%`;
}
async function loadImage(url) {
  const img = new Image();
  img.draggable = false;
  img.alt = '';
  img.src = url;
  await img.decode();
  return img;
}
async function show(files) {
  const entries = await Promise.all(Object.entries(config.assets).map(async ([key, path]) => {
    const file = files?.get(key);
    const url = file?.size ? URL.createObjectURL(file) : new URL(path, document.baseURI).href;
    try { return [key, await loadImage(url)]; }
    catch {
      if (file?.size) URL.revokeObjectURL(url);
      return [key, null];
    }
  }));
  const loaded = Object.fromEntries(entries);
  if ((githubPages ? requiredOnPages : required).some(key => !loaded[key])) {
    for (const img of Object.values(loaded)) {
      if (img?.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    }
    return false;
  }
  images = loaded;
  stage.style.setProperty('--ratio', images.background.naturalWidth / images.background.naturalHeight);
  images.background.id = 'background';
  stage.querySelector('#background').replaceWith(images.background);
  images.idle.alt = '草莓猫';
  sprite.append(...faces.map(name => images[name]).filter(Boolean));
  if (images.puff) images.puff.style.opacity = 0;
  for (const prop of props) {
    const image = images[prop.id];
    if (!image) continue;
    const { label, ...position } = config.props[prop.id];
    image.alt = label;
    prop.append(image);
    layout(prop, prop.id === 'rose' ? { ...position, ...roseHome() } : position);
    prop.hidden = false;
  }
  hand.append(...hands.map(name => images[name]).filter(Boolean));
  hand.style.width = `${config.handWidth * 100}%`;
  layout(room, config.room);
  layout(character, config.character);
  face('idle');
  setup.hidden = true;
  stage.hidden = false;
  view.hidden = false;
  character.style.setProperty('--breath-ms', `${config.breathMs}ms`);
  speak('welcome');
  scheduleBlink();
  return true;
}

// 保留两条可读消息。第三条仅在退场时短暂留在页面上。
function speak(key) {
  leavingMessage?.remove();
  leavingMessage = messages.length === 2 ? messages.pop() : undefined;
  if (leavingMessage) {
    const old = leavingMessage;
    old.dataset.slot = 'leaving';
    old.setAttribute('aria-hidden', 'true');
    old.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: reduceMotion.matches ? 0 : config.dialogueMs,
      fill: 'forwards',
    }).onfinish = () => old.remove();
  }
  if (messages[0]) messages[0].dataset.slot = 'previous';

  const bubble = document.createElement('p');
  bubble.className = 'speech';
  bubble.textContent = config.lines[key];
  if (images.bubble) {
    const frame = images.bubble;
    bubble.classList.add('has-frame');
    bubble.style.aspectRatio = `${frame.naturalWidth} / ${frame.naturalHeight}`;
    bubble.style.backgroundImage = `url("${frame.src}")`;
  }
  dialogue.style.setProperty('--dialogue-ms', `${reduceMotion.matches ? 0 : config.dialogueMs}ms`);
  messages.unshift(bubble);
  dialogue.append(bubble);
  bubble.animate([
    { opacity: 0, translate: reduceMotion.matches ? 'none' : '0 25%' },
    { opacity: 1, translate: 'none' },
  ], { duration: reduceMotion.matches ? 0 : config.dialogueMs, easing: 'ease-out' });
}

// 待机图始终保留布局尺寸。反馈图提前解码，叠在同一个画布位置。
function face(name) {
  const tilt = name === 'tiltLeft' || name === 'tiltRight';
  const active = images[name] || (tilt && images.pet) || images.idle;
  if (character.dataset.face === name) return;
  character.dataset.face = name;
  for (const img of sprite.children) img.style.visibility = img === active ? 'visible' : 'hidden';
}
function hit(x, y, area) {
  const box = character.getBoundingClientRect();
  return Math.hypot(((x - box.left) / box.width - area.x) / area.rx,
    ((y - box.top) / box.height - area.y) / area.ry) <= 1;
}
// 每 1.5 秒开始一次眨眼，闭眼时间计入周期。
function scheduleBlink(delay = config.blinkIntervalMs) {
  clearTimeout(blinkTimer);
  if (!images.blink || (drag && drag.prop.id !== 'rose') || feeding || character.dataset.face !== 'idle') return;
  blinkTimer = setTimeout(() => {
    face('blink');
    blinkTimer = setTimeout(() => {
      face('idle');
      scheduleBlink(config.blinkIntervalMs - config.blinkClosedMs);
    }, config.blinkClosedMs);
  }, delay);
}
function idle() {
  face('idle');
  scheduleBlink();
}

// 使用独立图层跟随鼠标，小手永远不会拦截拖放事件。
function updateHand(event = pointer) {
  pointer = event;
  if (!event || !['mouse', 'gesture'].includes(event.pointerType)) return;
  const box = room.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  const inside = x >= 0 && x < box.width && y >= 0 && y < box.height;
  const petting = event.canPet !== false && hit(event.clientX, event.clientY, petArea(event));
  const state = drag || event.pinched ? 'pinchHand' : petting ? 'petHand' : 'openHand';
  const active = images[state] || images.openHand;
  hand.dataset.state = state;
  const dot = !active && event.pointerType === 'gesture';
  hand.hidden = !inside || (!active && !dot);
  hand.classList.toggle('gesture-dot', dot);
  room.classList.toggle('has-hand', !hand.hidden);
  if (hand.hidden) return;
  for (const img of hand.children) img.hidden = img !== active;
  const [hotX, hotY] = config.handHotspot;
  if (dot) {
    hand.style.transform = offset(x - 6, y - 6);
    return;
  }
  const width = box.width * config.handWidth;
  const height = width * active.naturalHeight / active.naturalWidth;
  hand.style.transform = offset(x - width * hotX, y - height * hotY);
}
// 左右偏头与身体压缩共用节拍。松开后让当前回弹自然结束。
function petFrame() {
  const hasTilt = images.tiltLeft && images.tiltRight;
  face(hasTilt ? (petSide++ % 2 === 0 ? 'tiltLeft' : 'tiltRight') : 'pet');
  const [x, y] = config.squash;
  petPulse?.cancel();
  petPulse = animate(sprite, [
    { transform: 'scale(1)', easing: 'ease-in' },
    { transform: `scale(${x}, ${y})`, offset: .36, easing: 'ease-out' },
    { transform: 'scale(1)' },
  ], config.petFrameMs);
  if (images.heart) floatHeart();
}
function stopPetting() {
  clearTimeout(petTimer);
  clearInterval(petLoop);
  lastHeadX = undefined;
  headTravel = 0;
  if (petLoop !== undefined) {
    petLoop = undefined;
    petSide = 0;
    idle();
  }
}

// 位置以角色原始画布为基准，头顶和两侧给眼睛、鼻子、嘴留出空间。
const effectRegions = [
  [.22, .78, -.025, .09],
  [-.08, .02, .32, .50],
  [.98, 1.08, .32, .50],
  [.02, .24, .67, .91],
  [.76, .98, .67, .91],
];
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}
function particle(kind, width, frames, duration, region) {
  const box = room.getBoundingClientRect();
  const pet = character.getBoundingClientRect();
  const [left, right, top, bottom] = region ?? effectRegions[Math.floor(Math.random() * effectRegions.length)];
  const x = pet.left - box.left + pet.width * randomBetween(left, right);
  const y = pet.top - box.top + pet.height * randomBetween(top, bottom);
  const img = images[kind].cloneNode();
  img.alt = '';
  img.className = 'particle';
  img.dataset.effect = kind;
  img.style.left = `${x / box.width * 100}%`;
  img.style.top = `${y / box.height * 100}%`;
  img.style.width = `${width * 100}%`;
  effects.append(img);
  const fade = [{ opacity: 0 }, { opacity: 1, offset: .18 }, { opacity: 0 }];
  const motion = img.animate(reduceMotion.matches ? fade : frames, { duration });
  motion.onfinish = () => img.remove();
}
function floatHeart() {
  const width = config.heartWidth * randomBetween(...config.heartScale);
  const drift = randomBetween(.25, .65) * (Math.random() < .5 ? -1 : 1) * 100;
  particle('heart', width, [
    { transform: 'scale(.25)', opacity: 0, easing: 'ease-out' },
    { transform: 'translateY(-11%) scale(1)', opacity: 1, offset: .15, easing: 'ease-in-out' },
    { transform: `translate(${drift}%, -43%) scale(.87)`, opacity: .93, offset: .36, easing: 'ease-in-out' },
    { transform: `translate(${-drift * .45}%, -110%) scale(.9)`, opacity: .64, offset: .69, easing: 'ease-in-out' },
    { transform: `translate(${drift * .7}%, -186%) scale(.83)`, opacity: 0 },
  ], randomBetween(...config.heartMs));
}
function bloomRose() {
  const tilt = randomBetween(4, 9) * (Math.random() < .5 ? -1 : 1);
  particle('rose', config.roseWidth * randomBetween(...config.roseScale), [
    { transform: 'translateY(32%) scale(.12, .05)', opacity: 0, easing: 'ease-out' },
    { transform: 'translateY(5%) scale(.7, .88)', opacity: .94, offset: .22, easing: 'ease-out' },
    { transform: `rotate(${tilt}deg) scale(1.06)`, opacity: 1, offset: .41, easing: 'ease-in-out' },
    { transform: `rotate(${-tilt}deg) scale(.97)`, opacity: .95, offset: .61, easing: 'ease-in-out' },
    { transform: `rotate(${tilt * .5}deg) scale(1)`, opacity: .85, offset: .77, easing: 'ease-in' },
    { transform: 'scale(.32)', opacity: 0 },
  ], randomBetween(...config.roseMs), config.roseRegion);
}
function stopBlooming() {
  clearInterval(roseLoop);
  roseLoop = undefined;
}
function startBlooming() {
  if (roseLoop !== undefined) return;
  bloomRose();
  roseLoop = setInterval(bloomRose, config.roseIntervalMs);
}
function roseOnCharacter(prop, touch = false) {
  const box = prop.getBoundingClientRect();
  return hit(box.left + box.width / 2, box.top + box.height / 2, touch ? config.touch.roseReach : config.roseReach);
}
function animate(element, frames, duration) {
  return element.animate(frames, { duration: reduceMotion.matches ? 0 : duration, easing: 'ease-out' });
}
function offset(x, y) { return `translate(${x}px, ${y}px)`; }
function moveProp(event) {
  drag.dx = event.clientX - drag.x;
  drag.dy = event.clientY - drag.y;
  drag.prop.style.transform = offset(drag.dx, drag.dy);
  if (drag.prop.id === 'rose' && !roseOnCharacter(drag.prop, event.pointerType === 'touch')) stopBlooming();
}

function petArea(event) {
  if (event.pointerType === 'gesture') return config.gesturePet.area;
  return event.pointerType === 'touch' ? config.touch.head : config.head;
}

function moveInteraction(event) {
  updateHand(event);
  if (drag?.id === event.pointerId) {
    moveProp(event);
    return;
  }
  if (drag || feeding || event.canPet === false) {
    stopPetting();
    return;
  }
  if (!hit(event.clientX, event.clientY, petArea(event))) {
    stopPetting();
    return;
  }
  const gesture = event.pointerType === 'gesture';
  const distance = Math.abs(event.clientX - (lastHeadX ?? event.clientX));
  if (gesture) {
    // 小幅抖动不累计，单次横移达到阈值即触发，无需折返。
    lastHeadX ??= event.clientX;
    if (distance < room.clientWidth * config.gesturePet.minHorizontalTravel) return;
    lastHeadX = event.clientX;
  } else {
    if (lastHeadX === event.clientX) return;
    lastHeadX = event.clientX;
    headTravel += distance;
    if (headTravel < character.clientWidth * config.petDistance) return;
  }
  if (petLoop === undefined) {
    speak('pet');
    clearTimeout(blinkTimer);
    petFrame();
    petLoop = setInterval(petFrame, config.petFrameMs);
  }
  clearTimeout(petTimer);
  petTimer = setTimeout(stopPetting, gesture ? config.gesturePet.releaseMs : config.petReleaseMs);
}

function leaveInteraction() {
  pointer = undefined;
  hand.hidden = true;
  room.classList.remove('has-hand');
  stopPetting();
}

room.addEventListener('pointerenter', event => {
  if (!cameraSession?.active && event.pointerType === 'mouse') updateHand(event);
});
room.addEventListener('pointermove', event => {
  if (!cameraSession?.active && event.pointerType === 'mouse') moveInteraction(event);
});
room.addEventListener('pointerleave', () => {
  if (!cameraSession?.active) leaveInteraction();
});

function startDrag(prop, event) {
  if (feeding || drag) return;
  stopPetting();
  returnMotions.get(prop)?.cancel();
  drag = { prop, id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
  if (prop.id !== 'rose') {
    clearTimeout(blinkTimer);
    face('expect');
  }
  updateHand(event);
  room.classList.add('dragging');
  prop.classList.add('held');
  if (event.pointerType === 'mouse') prop.setPointerCapture(event.pointerId);
}

// 两张全身图共用脚底支点，在每次下压时切入鼓腮，回弹时渐回咀嚼图。
function animateChewing() {
  const timing = { duration: config.chewMs / config.chewBites, iterations: config.chewBites };
  const motions = [];
  if (!reduceMotion.matches) {
    motions.push(sprite.animate([
      { transform: 'translateY(0) scale(1)', easing: 'ease-in' },
      { transform: 'translateY(.9%) scale(1.035, .958)', offset: .31, easing: 'ease-out' },
      { transform: 'translateY(-1.3%) scale(.996, 1.014)', offset: .66, easing: 'ease-in-out' },
      { transform: 'translateY(0) scale(1)' },
    ], timing));
  }
  if (images.puff) {
    images.puff.style.visibility = 'visible';
    motions.push(images.puff.animate([
      { opacity: 0 },
      { opacity: 1, offset: .31 },
      { opacity: 1, offset: .48 },
      { opacity: 0, offset: .76 },
      { opacity: 0 },
    ], timing));
  }
  return motions;
}

// 佩戴位置以角色画布为参照，窗口缩放后重新映射到房间。
function roseHome() { return mobile.matches ? config.touch.roseHome : config.props.rose; }

function rosePlacement(prop, touch) {
  if (!roseOnCharacter(prop, touch)) return null;
  const flower = prop.getBoundingClientRect();
  const pet = character.getBoundingClientRect();
  return { x: (flower.left - pet.left) / pet.width, y: (flower.top - pet.top) / pet.height };
}

function positionAttachedRose(prop) {
  const box = room.getBoundingClientRect();
  const pet = character.getBoundingClientRect();
  layout(prop, {
    left: (pet.left + roseAttachment.x * pet.width - box.left) / box.width,
    top: (pet.top + roseAttachment.y * pet.height - box.top) / box.height,
  });
}

function placeRose(prop, dropped, frozenPlacement, touch) {
  const from = prop.getBoundingClientRect();
  if (dropped) {
    roseAttachment = frozenPlacement === undefined ? rosePlacement(prop, touch) : frozenPlacement;
  }
  prop.style.transform = '';
  if (roseAttachment) {
    positionAttachedRose(prop);
    startBlooming();
    if (dropped) {
      speak('rose');
      return;
    }
  } else {
    const { left, top } = roseHome();
    layout(prop, { left, top });
    stopBlooming();
  }
  const to = prop.getBoundingClientRect();
  if (from.left !== to.left || from.top !== to.top) {
    returnMotions.set(prop, animate(prop, [
      { transform: offset(from.left - to.left, from.top - to.top) }, { transform: 'none' },
    ], config.returnMs));
  }
}

async function finishDrag(event, dropped) {
  if (drag?.id !== event.pointerId) return;
  const { prop, roseRelease } = drag;
  if (dropped && !roseRelease) moveProp(event);
  const { dx, dy } = drag;
  drag = undefined;
  room.classList.remove('dragging');
  prop.classList.remove('held');
  updateHand(dropped ? event : pointer);
  if (prop.id === 'rose') {
    placeRose(prop, dropped, roseRelease?.placement, event.pointerType === 'touch');
    return;
  }
  prop.style.transform = '';
  // 用松开时指针的位置判断投喂。取消、失去捕获和窗口缩放统一复位。
  if (!dropped || !hit(event.clientX, event.clientY, (event.pointerType === 'touch' ? config.touch.feedFace : config.feedFace))) {
    idle();
    const motion = animate(prop, [{ transform: offset(dx, dy) }, { transform: 'none' }], config.returnMs);
    returnMotions.set(prop, motion);
    return;
  }
  feeding = true;
  face('chew');
  speak('feed');
  prop.style.visibility = 'hidden';
  petPulse?.cancel();
  const chewing = animateChewing();
  await new Promise(resolve => setTimeout(resolve, config.chewMs));
  for (const motion of chewing) motion.cancel();
  face('belly');
  await new Promise(resolve => setTimeout(resolve, config.bellyMs));
  feeding = false;
  idle();
  prop.style.visibility = '';
}

for (const prop of props) {
  prop.addEventListener('pointerdown', event => {
    if (cameraSession?.active || event.button !== 0 || event.pointerType !== 'mouse') return;
    event.preventDefault();
    startDrag(prop, event);
  });
  prop.addEventListener('pointerup', event => finishDrag(event, true));
  prop.addEventListener('pointercancel', event => finishDrag(event, false));
  prop.addEventListener('lostpointercapture', event => finishDrag(event, false));
}
function finishTouch(event, dropped) {
  if (event.pointerId !== touchPointer) return;
  touchPointer = undefined;
  finishDrag(event, dropped);
  stopPetting();
}

room.addEventListener('pointerdown', event => {
  if (!mobile.matches || event.pointerType !== 'touch' || cameraSession?.active ||
      touchPointer !== undefined || drag || feeding) return;
  const exact = event.target.closest('.prop');
  const prop = exact || nearestProp(event, config.touch.grabMargin);
  if (!prop && !hit(event.clientX, event.clientY, config.touch.head)) return;
  event.preventDefault();
  touchPointer = event.pointerId;
  room.setPointerCapture(event.pointerId);
  if (prop) startDrag(prop, event);
  else moveInteraction(event);
});
room.addEventListener('pointermove', event => {
  if (event.pointerId === touchPointer) moveInteraction(event);
});
room.addEventListener('pointerup', event => finishTouch(event, true));
room.addEventListener('pointercancel', event => finishTouch(event, false));
room.addEventListener('lostpointercapture', event => finishTouch(event, false));

window.addEventListener('resize', () => {
  if (touchPointer !== undefined) finishTouch({ pointerId: touchPointer }, false);
  if (drag) finishDrag({ pointerId: drag.id }, false);
  if (roseAttachment) positionAttachedRose(document.querySelector('#rose'));
});
// 素材保存在当前浏览器，下一次打开可直接进入主界面。
async function localAssets(files) {
  if (!globalThis.indexedDB) return undefined;
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('virtual-pet-assets', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('imports');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('imports', files ? 'readwrite' : 'readonly');
      const store = tx.objectStore('imports');
      const request = files ? store.put([...files].filter(([, file]) => file.size), 'current') : store.get('current');
      tx.oncomplete = () => { db.close(); resolve(files ? undefined : new Map(request.result)); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

setup.addEventListener('submit', async event => {
  event.preventDefault();
  const button = setup.querySelector('button');
  button.disabled = true;
  const files = new FormData(setup);
  const ok = await show(files);
  if (ok) localAssets(files).catch(() => {});
  setup.querySelector('#error').textContent = ok ? '' : '请确认前三张图均为浏览器可读取的图片。';
  button.disabled = false;
});
if (githubPages) {
  // 在线访客直接使用随站点发布的素材，不读取或要求导入本地图片。
  show().then(ok => { document.querySelector('#assets-pending').hidden = ok; });
} else {
  localAssets().catch(() => undefined).then(show).then(ok => { setup.hidden = ok; });
}

function nearestProp(event, margin, allowRose = true) {
  let nearest = margin, target;
  for (const prop of props) {
    if ((!allowRose && prop.id === 'rose') || prop.hidden || prop.style.visibility === 'hidden') continue;
    const rect = prop.getBoundingClientRect();
    const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right);
    const dy = Math.max(rect.top - event.clientY, 0, event.clientY - rect.bottom);
    const distance = Math.hypot(dx, dy);
    if (distance <= nearest) {
      nearest = distance;
      target = prop;
    }
  }
  return target;
}

function handleGesture(gesture) {
  if (!gesture.visible) {
    if (gesture.expired && drag?.id === gesturePointer) finishDrag({ pointerId: gesturePointer }, false);
    leaveInteraction();
    return;
  }
  const box = room.getBoundingClientRect();
  const event = {
    clientX: box.left + gesture.x * box.width,
    clientY: box.top + gesture.y * box.height,
    pointerType: 'gesture',
    pointerId: gesturePointer,
    canPet: gesture.canPet,
    pinched: gesture.pinched,
  };
  if (event.canPet && !gesture.change && !drag && gesture.palm) {
    const palmX = box.left + gesture.palm.x * box.width;
    const palmY = box.top + gesture.palm.y * box.height;
    event.canPet = hit(palmX, palmY, config.gesturePet.area);
    if (event.canPet) {
      event.clientX = palmX;
      event.clientY = palmY;
    }
  }
  // 张开手指的第一帧冻结玫瑰，松手确认期间不再读取指尖来计算花的位置。
  if (drag?.id === gesturePointer && drag.prop.id === 'rose') {
    if (gesture.releasing || gesture.change === 'release') {
      drag.roseRelease ??= { placement: rosePlacement(drag.prop) };
      if (gesture.change === 'release') finishDrag(event, true);
      else updateHand(event);
      return;
    }
    if (drag.roseRelease) {
      // 短暂抖动后重新捏紧，从冻结点继续拖，避免跳到当前指尖位置。
      drag.x = event.clientX - drag.dx;
      drag.y = event.clientY - drag.dy;
      drag.roseRelease = undefined;
    }
  }
  if (gesture.change === 'grab') {
    const exact = document.elementFromPoint(event.clientX, event.clientY)?.closest('.prop');
    let target = exact || nearestProp(event, box.width * config.gestureGrabMargin, false);
    if (target?.id === 'rose' && gesture.pinchStart) {
      const start = document.elementFromPoint(
        box.left + gesture.pinchStart.x * box.width, box.top + gesture.pinchStart.y * box.height);
      if (start?.closest('.prop') !== target) target = null;
    }
    if (target && room.contains(target)) startDrag(target, event);
  }
  if (gesture.change === 'release' && drag?.id === gesturePointer) finishDrag(event, true);
  else moveInteraction(event);
}

function useMouse(message = `${pointingMode()}模式`) {
  const session = cameraSession;
  cameraSession = undefined;
  session?.controller.abort();
  cameraPreview.hidden = true;
  if (drag?.id === gesturePointer) finishDrag({ pointerId: gesturePointer }, false);
  leaveInteraction();
  cameraToggle.setAttribute('aria-pressed', 'false');
  cameraToggle.textContent = '开启摄像头';
  cameraStatus.textContent = message;
  syncModeControls();
}

function cameraPolicyAllows() {
  const policy = document.permissionsPolicy ?? document.featurePolicy;
  return policy?.allowsFeature('camera');
}

async function cameraFailureMessage(error) {
  if (error.cameraStage === 'model') return 'MediaPipe 模型或运行文件加载失败，请检查项目文件是否解压完整';
  if (error.cameraStage === 'detect') return '手势识别运行中断';
  if (error.cameraStage === 'ended') return '摄像头已断开';
  if (error.cameraStage === 'video') return '摄像头已打开，但浏览器无法播放视频流';
  if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
    if (cameraPolicyAllows() === false) return window.self !== window.top
      ? '嵌入式预览未获准使用摄像头，请在独立标签页或 localhost 打开'
      : '当前页面的权限策略禁止摄像头，请使用 localhost';
    const permission = await navigator.permissions?.query({ name: 'camera' }).catch(() => undefined);
    if (permission?.state === 'denied') return '浏览器拒绝了当前网址的摄像头请求，请检查地址栏的网站权限';
    if (permission?.state === 'prompt') return '摄像头请求未获授权，请重新点击并在浏览器提示中选择允许';
    return window.self !== window.top
      ? '摄像头请求被拒绝，请在独立标签页打开以排除预览嵌入限制'
      : '摄像头请求被浏览器或系统拒绝，请检查当前网址权限及系统隐私设置';
  }
  return {
    NotFoundError: '未找到可用的摄像头',
    NotReadableError: '摄像头无法读取，可能正被其他程序占用或设备异常',
    OverconstrainedError: '摄像头不支持请求的视频设置',
    AbortError: '摄像头启动中断，请重试',
    InvalidStateError: '当前页面未处于活动状态，请切回此标签页后重试',
  }[error.name] || '摄像头启动失败，请检查设备后重试';
}

cameraToggle.addEventListener('click', () => {
  if (cameraSession) useMouse();
  else startCamera();
});

async function startCamera() {
  if (cameraSession) return;
  if (!window.isSecureContext) {
    useMouse(`摄像头需要 HTTPS 或 localhost，已切回${pointingMode()}模式`);
    return;
  }
  if (cameraPolicyAllows() === false) {
    const reason = await cameraFailureMessage({ name: 'NotAllowedError' });
    useMouse(`${reason}，已切回${pointingMode()}模式`);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    useMouse(`当前浏览器不提供摄像头接口，已切回${pointingMode()}模式`);
    return;
  }
  const session = { controller: new AbortController(), active: false };
  cameraSession = session;
  cameraToggle.textContent = `切回${pointingMode()}`;
  cameraStatus.textContent = '正在开启摄像头…';
  syncModeControls();
  const onFailure = async error => {
    if (cameraSession !== session) return;
    console.info('摄像头诊断', { name: error.name, stage: error.cameraStage,
      embedded: window.self !== window.top, policyAllowsCamera: cameraPolicyAllows() });
    const reason = await cameraFailureMessage(error);
    if (cameraSession === session) useMouse(`${reason}，已切回${pointingMode()}模式`);
  };
  try {
    // iOS 和内置浏览器在按钮点击产生的用户手势内直接申请摄像头。
    let stream;
    if (mobile.matches) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' } } });
      const closeTracks = () => stream.getTracks().forEach(track => track.stop());
      if (session.controller.signal.aborted) closeTracks();
      else session.controller.signal.addEventListener('abort', closeTracks, { once: true });
      session.controller.signal.throwIfAborted();
    }
    const { startHandCamera } = await import('./hand-camera.js?v=6').catch(error => {
      throw Object.assign(error, { cameraStage: 'model' });
    });
    session.controller.signal.throwIfAborted();
    await startHandCamera({
      signal: session.controller.signal,
      preview: cameraCanvas,
      capturedStream: stream,
      onGesture: gesture => { if (cameraSession === session && session.active) handleGesture(gesture); },
      onFailure,
    });
    if (cameraSession !== session) return;
    if (drag) finishDrag({ pointerId: drag.id }, false);
    leaveInteraction();
    if (touchPointer !== undefined) finishTouch({ pointerId: touchPointer }, false);
    session.active = true;
    cameraToggle.setAttribute('aria-pressed', 'true');
    cameraPreview.hidden = false;
    setPreviewExpanded(true);
    cameraStatus.textContent = gestureModeLabel();
    syncModeControls();
    offerGuide();
  } catch (error) {
    onFailure(error);
  }
}
window.addEventListener('pagehide', () => { if (cameraSession) useMouse(); });
