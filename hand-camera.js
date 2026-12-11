import { FilesetResolver, HandLandmarker } from './vendor/mediapipe/vision_bundle.mjs';

const paths = new URL('./vendor/mediapipe/', import.meta.url);
const tuning = {
  pinchClose: .30,
  pinchRelease: .48,
  pinchMs: 60,
  releaseMs: 75,
  lostMs: 280,
  frameMs: 30,
  margin: .12,
  smoothSlow: .24,
  smoothFast: .70,
};
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function smoothPoint(previous, point) {
  const normalize = value => clamp((value - tuning.margin) / (1 - tuning.margin * 2), .002, .998);
  const target = { x: normalize(1 - point.x), y: normalize(point.y) };
  if (!previous) return target;
  const jump = Math.hypot(previous.x - target.x, previous.y - target.y);
  const speed = tuning.smoothSlow + (tuning.smoothFast - tuning.smoothSlow) * clamp(jump / .12, 0, 1);
  return { x: previous.x + (target.x - previous.x) * speed, y: previous.y + (target.y - previous.y) * speed };
}

export function createGestureTracker() {
  let cursor, palm, lastSeen, candidate, candidateAt, pinchStart, pinched = false, requireRelease = false;
  return function track(points, now, aspect = 1) {
    const distance = (a, b) => Math.hypot(
      (points[a].x - points[b].x) * aspect, points[a].y - points[b].y);
    const valid = points?.length === 21 && points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    const palmSize = valid ? (distance(0, 9) + distance(5, 17)) / 2 : 0;
    if (palmSize < .018) {
      candidate = undefined;
      palm = undefined;
      const expired = lastSeen !== undefined && now - lastSeen >= tuning.lostMs;
      if (expired) {
        cursor = undefined;
        pinched = false;
        requireRelease = true;
      }
      return { visible: false, expired };
    }
    lastSeen = now;
    const ratio = distance(4, 8) / palmSize;
    if (requireRelease && ratio >= tuning.pinchRelease) requireRelease = false;
    const next = requireRelease ? false : pinched ? ratio < tuning.pinchRelease : ratio <= tuning.pinchClose;
    let change;
    let beginningPinch = false;
    if (next === pinched) candidate = undefined;
    else if (candidate !== next) {
      candidate = next;
      candidateAt = now;
      beginningPinch = next;
    } else if (now - candidateAt >= (next ? tuning.pinchMs : tuning.releaseMs)) {
      pinched = next;
      change = next ? 'grab' : 'release';
      candidate = undefined;
    }

    // 掌心用手腕和四个指根估算，与指尖弯曲程度无关。
    palm = smoothPoint(palm, palmCenter(points));
    cursor = smoothPoint(cursor, points[8]);
    if (beginningPinch) pinchStart = cursor;
    const canPet = !pinched && candidate !== true && !requireRelease;
    return {
      ...cursor, palm, visible: true, pinched, canPet, change,
      releasing: candidate === false,
      pinchStart: change === 'grab' ? pinchStart : undefined,
    };
  };
}

function palmCenter(points) {
  const bases = [0, 5, 9, 13, 17].map(index => points[index]);
  return {
    x: bases.reduce((sum, point) => sum + point.x, 0) / bases.length,
    y: bases.reduce((sum, point) => sum + point.y, 0) / bases.length,
  };
}

function drawPreview(canvas, video, points) {
  if (!canvas || canvas.hidden) return;
  const { videoWidth: width, videoHeight: height } = video;
  if (!width || !height) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext('2d');
  if (!context) return;
  // 镜头和骨骼用同一组坐标及镜像变换，防止连线与手部错位。
  context.setTransform(-1, 0, 0, 1, width, 0);
  context.drawImage(video, 0, 0, width, height);
  if (points?.length !== 21) return;
  context.strokeStyle = '#92f2a8';
  context.lineWidth = Math.max(2, width / 180);
  context.lineCap = 'round';
  context.beginPath();
  for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
    context.moveTo(points[start].x * width, points[start].y * height);
    context.lineTo(points[end].x * width, points[end].y * height);
  }
  context.stroke();
  context.fillStyle = '#fff2a4';
  for (const point of points) {
    context.beginPath();
    context.arc(point.x * width, point.y * height, Math.max(2.5, width / 140), 0, Math.PI * 2);
    context.fill();
  }
}

export async function startHandCamera({ signal, preview, capturedStream, onGesture, onFailure }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('此页面无法使用摄像头，请通过 HTTPS 或 localhost 打开');
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  if (capturedStream) {
    // iOS WebKit 更可靠地播放挂载到 DOM 的静音内联视频。
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:.01;pointer-events:none';
    document.body.append(video);
  }
  let stream = capturedStream, detector, frame;
  let stage = 'capture';
  function stop() {
    cancelAnimationFrame(frame);
    video.pause();
    video.srcObject = null;
    if (capturedStream) video.remove();
    if (preview) preview.width = preview.width;
    for (const track of stream?.getTracks() ?? []) track.stop();
    detector?.close();
    detector = undefined;
  }
  signal.addEventListener('abort', stop, { once: true });
  try {
    stream ??= await navigator.mediaDevices.getUserMedia({ audio: false, video: {
      facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
    } });
    signal.throwIfAborted();
    stage = 'video';
    video.srcObject = stream;
    await video.play();
    signal.throwIfAborted();
    stage = 'model';
    const files = await FilesetResolver.forVisionTasks(new URL('wasm/', paths).href.replace(/\/$/, ''));
    signal.throwIfAborted();
    detector = await HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('hand_landmarker.task', paths).href, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: .55,
      minHandPresenceConfidence: .55,
      minTrackingConfidence: .5,
    });
    signal.throwIfAborted();
    stage = 'ended';
    if (stream.getVideoTracks().some(track => track.readyState === 'ended')) {
      throw new Error('摄像头已断开');
    }
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => onFailure(Object.assign(new Error('摄像头已断开'), { cameraStage: 'ended' })), { once: true });
    }

    // 视频始终在内存中处理。只对新帧推理，且限制频率以保持界面响应。
    const trackGesture = createGestureTracker();
    let previousTime = -1, previousFrame = -Infinity;
    function tick(now) {
      if (signal.aborted) return;
      try {
        if (video.readyState >= 2 && video.currentTime !== previousTime && now - previousFrame >= tuning.frameMs) {
          previousTime = video.currentTime;
          previousFrame = now;
          const results = detector.detectForVideo(video, now);
          const points = results.landmarks[0];
          drawPreview(preview, video, points);
          onGesture(trackGesture(points, now, video.videoWidth / video.videoHeight));
        } else if (now - previousFrame > 400) {
          onGesture(trackGesture(undefined, now));
        }
        frame = requestAnimationFrame(tick);
      } catch (error) {
        onFailure(Object.assign(new Error(error.message, { cause: error }), { cameraStage: 'detect' }));
      }
    }
    frame = requestAnimationFrame(tick);
  } catch (error) {
    stop();
    throw Object.assign(new Error(error.message, { cause: error }), { name: error.name, cameraStage: stage });
  }
}
