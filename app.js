import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from './vendor/CSS3DRenderer.js';
import { getAllPhotos, savePhoto, deletePhoto } from './db.js';

const $ = selector => document.querySelector(selector);
const ui = {
  scene: $('#scene'), title: $('#app-title'), count: $('#photo-count'), localNote: $('#local-note'),
  empty: $('#empty-state'), importButton: $('#import-btn'), emptyImport: $('#empty-import-btn'), photoInput: $('#photo-input'),
  rotateButton: $('#rotate-btn'), rotateIcon: $('#rotate-icon'), settingsButton: $('#settings-btn'),
  settings: $('#settings'), settingsClose: $('#settings-close'), titleForm: $('#title-form'), titleInput: $('#title-input'),
  installButton: $('#install-btn'), backupButton: $('#backup-btn'), restoreButton: $('#restore-btn'), restoreInput: $('#restore-input'),
  storageInfo: $('#storage-info'), persistButton: $('#persist-btn'), viewer: $('#viewer'), viewerClose: $('#viewer-close'),
  viewerImage: $('#viewer-image'), viewerName: $('#viewer-name'), viewerDate: $('#viewer-date'), deleteButton: $('#delete-btn'),
  confirm: $('#confirm'), confirmTitle: $('#confirm-title'), confirmMessage: $('#confirm-message'),
  confirmCancel: $('#confirm-cancel'), confirmOk: $('#confirm-ok'), progress: $('#progress-panel'),
  progressLabel: $('#progress-label'), progressValue: $('#progress-value'), progressBar: $('#progress-bar'), toast: $('#toast')
};

let photos = [];
let isDemo = false;
let selectedPhoto = null;
let autoRotate = localStorage.getItem('universe-auto-rotate') !== 'false';
let deferredInstallPrompt = null;
let confirmResolver = null;
let toastTimer = 0;
let busy = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 1, 4000);
const renderer = new CSS3DRenderer();
const sphere = new THREE.Group();
scene.add(sphere);
renderer.domElement.style.position = 'absolute';
renderer.domElement.style.inset = '0';
ui.scene.appendChild(renderer.domElement);

let radius = 260;
let yaw = .35;
let pitch = -.14;
let velocityX = 0;
let velocityY = 0;
let lastFrame = performance.now();
let resizeTimer = 0;
const pointers = new Map();
let dragging = false;
let didDrag = false;
let pressedPhoto = null;
let lastX = 0;
let lastY = 0;
let pinchDistance = 0;
let suppressClickUntil = 0;

const palettes = [
  ['#eaa3ad','#f4d0ae','#738d89','#364f55'], ['#8db9dc','#efcfaa','#8fa38d','#4b665d'],
  ['#c5a0d3','#eeb9bd','#807590','#48465f'], ['#eeb584','#f2d7a6','#88a38e','#4f6d5c'],
  ['#85bcc8','#eec5b4','#768f9f','#465b6c'], ['#e89ca8','#c7b1d9','#9b87a8','#5e506e'],
  ['#a2c6a9','#eddaa4','#6e907a','#3e5b4b'], ['#b2a2d8','#eeb7a4','#827a9e','#4e4966']
];

function demoArt(i) {
  const p = palettes[i % palettes.length];
  const sunX = 42 + (i * 31) % 150;
  const shift = (i * 19) % 58;
  const couple = i % 3 === 0 ? '<circle cx="108" cy="145" r="6" fill="#29252b"/><circle cx="122" cy="144" r="6" fill="#29252b"/><path d="M101 169 Q108 148 115 169 M116 169 Q123 148 130 169" fill="#29252b"/>' : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient></defs><rect width="220" height="220" fill="url(#s)"/><circle cx="${sunX}" cy="58" r="23" fill="#fff1cf" opacity=".88"/><path d="M0 ${132+shift/5} L${44+shift} 70 L91 127 L137 62 L220 139 V220 H0Z" fill="${p[2]}" opacity=".85"/><path d="M0 156 L56 109 L107 158 L166 96 L220 145 V220 H0Z" fill="${p[3]}" opacity=".88"/><path d="M0 177 Q65 151 124 177 T220 170 V220 H0Z" fill="${p[1]}" opacity=".45"/>${couple}<path d="M20 38 q10 -8 20 0 q10 -8 20 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".65"/></svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

function makeDemoPhotos() {
  return Array.from({ length: 84 }, (_, i) => ({
    id: `demo-${i}`, name: '示例回忆', createdAt: Date.now(), url: demoArt(i), demo: true
  }));
}

function updatePhotoCount() {
  if (isDemo) ui.count.textContent = `${photos.length} 张示例照片 · 导入后自动替换`;
  else ui.count.textContent = photos.length ? `${photos.length} 段回忆，围成一个宇宙` : '等待第一段回忆';
  ui.empty.hidden = photos.length !== 0;
  ui.scene.style.visibility = photos.length ? 'visible' : 'hidden';
  ui.localNote.innerHTML = isDemo
    ? '<span class="status-dot"></span>导入后将自动保存在本机'
    : '<span class="status-dot"></span>照片仅保存在当前设备';
}

function clearSphere() {
  while (sphere.children.length) {
    const object = sphere.children[0];
    object.element.remove();
    sphere.remove(object);
  }
}

function rebuildSphere() {
  clearSphere();
  const width = ui.scene.clientWidth || innerWidth;
  const height = ui.scene.clientHeight || innerHeight;
  radius = Math.max(185, Math.min(385, Math.min(width, height) * .54));
  const count = Math.max(1, photos.length);
  const baseSize = Math.max(52, Math.min(86, Math.sqrt(110 / count) * 78));
  const cardSize = width < 520 ? baseSize * .8 : baseSize;
  const golden = Math.PI * (3 - Math.sqrt(5));
  photos.forEach((photo, i) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'photo-card';
    element.style.width = `${cardSize}px`;
    element.style.height = `${cardSize}px`;
    element.setAttribute('aria-label', `查看照片：${photo.name || '我们的回忆'}`);
    const image = document.createElement('img');
    image.src = photo.url;
    image.alt = '';
    image.draggable = false;
    image.className = 'photo-front';
    element.appendChild(image);
    const backImage = image.cloneNode();
    backImage.className = 'photo-back';
    element.appendChild(backImage);
    element.__photo = photo;
    element.addEventListener('click', event => {
      event.stopPropagation();
      if (event.detail !== 0 || Date.now() < suppressClickUntil || didDrag) return;
      openViewer(photo);
    });
    const object = new CSS3DObject(element);
    const phi = Math.acos(1 - 2 * (i + .5) / count);
    const theta = golden * i;
    object.position.setFromSphericalCoords(radius, phi, theta);
    object.lookAt(object.position.clone().multiplyScalar(2));
    sphere.add(object);
  });
  camera.aspect = width / Math.max(1, height);
  camera.position.z = radius * 3.15;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  updatePhotoCount();
}

function releasePhotoUrls() {
  photos.forEach(photo => {
    if (!photo.demo && photo.url?.startsWith('blob:')) URL.revokeObjectURL(photo.url);
  });
}

function setPhotos(next, demo = false) {
  releasePhotoUrls();
  photos = next;
  isDemo = demo;
  rebuildSphere();
}

async function loadSavedPhotos() {
  try {
    const records = await getAllPhotos();
    if (records.length) {
      setPhotos(records.map(record => ({ ...record, url: URL.createObjectURL(record.blob) })), false);
    } else if (localStorage.getItem('universe-demo-disabled') === 'true') {
      setPhotos([], false);
    } else {
      setPhotos(makeDemoPhotos(), true);
    }
  } catch (error) {
    console.error(error);
    setPhotos(makeDemoPhotos(), true);
    showToast('本地照片库暂时不可用，导入前请检查浏览器存储权限');
  }
}

function showToast(message, duration = 2800) {
  clearTimeout(toastTimer);
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  toastTimer = setTimeout(() => { ui.toast.hidden = true; }, duration);
}

function setProgress(label, value) {
  ui.progress.hidden = false;
  ui.progressLabel.textContent = label;
  ui.progressValue.textContent = `${Math.round(value)}%`;
  ui.progressBar.style.width = `${value}%`;
}

function hideProgress() {
  ui.progress.hidden = true;
  ui.progressBar.style.width = '0%';
}

function setBusy(value) {
  busy = value;
  ui.importButton.disabled = value;
  ui.emptyImport.disabled = value;
  ui.backupButton.disabled = value;
  ui.restoreButton.disabled = value;
}

function createId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function decodeImage(file) {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* Use the image element fallback below. */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function compressPhoto(file) {
  const decoded = await decodeImage(file);
  try {
    if (!decoded.width || !decoded.height) throw new Error('无法读取图片尺寸');
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#111';
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.source, 0, 0, width, height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .86));
    if (!blob) throw new Error('图片压缩失败');
    return blob;
  } finally {
    decoded.close();
  }
}

async function choosePhotos() {
  if (busy) return;
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  ui.photoInput.click();
}

async function importPhotos(fileList) {
  const files = Array.from(fileList).filter(file => file.type.startsWith('image/')).slice(0, 60);
  if (!files.length) return;
  setBusy(true);
  const imported = [];
  let failed = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setProgress(`正在导入 ${i + 1} / ${files.length}`, i / files.length * 100);
      try {
        const blob = await compressPhoto(file);
        const record = {
          id: createId(), name: file.name.replace(/\.[^.]+$/, '') || '我们的回忆',
          createdAt: Date.now() + i, type: 'image/jpeg', blob
        };
        await savePhoto(record);
        imported.push({ ...record, url: URL.createObjectURL(blob) });
      } catch (error) {
        console.error('导入失败：', file.name, error);
        failed++;
      }
    }
    if (imported.length) {
      const next = isDemo ? [] : photos.slice();
      next.push(...imported);
      localStorage.setItem('universe-demo-disabled', 'true');
      setPhotos(next, false);
    }
    setProgress('导入完成', 100);
    if (failed) showToast(`已导入 ${imported.length} 张，${failed} 张格式无法读取`);
    else showToast(`已把 ${imported.length} 张新回忆放上星球`);
  } catch (error) {
    console.error(error);
    showToast('导入失败，请检查手机存储空间后重试');
  } finally {
    setBusy(false);
    ui.photoInput.value = '';
    setTimeout(hideProgress, 500);
    updateStorageInfo();
  }
}

function openViewer(photo) {
  selectedPhoto = photo;
  ui.viewerImage.src = photo.url;
  ui.viewerName.textContent = photo.name || '我们的回忆';
  ui.viewerDate.textContent = photo.demo ? '示例照片' : new Date(photo.createdAt).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  ui.deleteButton.hidden = Boolean(photo.demo);
  ui.viewer.hidden = false;
  ui.viewerClose.focus();
}

function closeViewer() {
  ui.viewer.hidden = true;
  selectedPhoto = null;
}

function openSettings() {
  ui.titleInput.value = ui.title.textContent;
  ui.settings.hidden = false;
  ui.settingsClose.focus();
  updateStorageInfo();
}

function closeSettings() {
  ui.settings.hidden = true;
  ui.settingsButton.focus();
}

function askConfirm(title, message, okText = '确认') {
  ui.confirmTitle.textContent = title;
  ui.confirmMessage.textContent = message;
  ui.confirmOk.textContent = okText;
  ui.confirm.hidden = false;
  ui.confirmCancel.focus();
  return new Promise(resolve => { confirmResolver = resolve; });
}

function resolveConfirm(value) {
  ui.confirm.hidden = true;
  confirmResolver?.(value);
  confirmResolver = null;
}

async function removeSelectedPhoto() {
  if (!selectedPhoto || selectedPhoto.demo) return;
  const photo = selectedPhoto;
  const confirmed = await askConfirm('删除这段回忆？', '这张照片只会从当前设备的小星球中删除，不会影响手机相册里的原图。', '删除照片');
  if (!confirmed) return;
  try {
    await deletePhoto(photo.id);
    const index = photos.findIndex(item => item.id === photo.id);
    if (index >= 0) photos.splice(index, 1);
    if (photo.url.startsWith('blob:')) URL.revokeObjectURL(photo.url);
    closeViewer();
    localStorage.setItem('universe-demo-disabled', 'true');
    rebuildSphere();
    showToast('这张照片已从小星球移除');
  } catch (error) {
    console.error(error);
    showToast('删除失败，请稍后重试');
  }
}

function extensionFor(type) {
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  return 'jpg';
}

async function backupPhotos() {
  const realPhotos = photos.filter(photo => !photo.demo && photo.blob);
  if (!realPhotos.length) { showToast('还没有需要备份的照片'); return; }
  if (!window.JSZip) { showToast('备份组件未加载，请联网刷新后重试'); return; }
  closeSettings();
  setBusy(true);
  try {
    const zip = new JSZip();
    const manifest = [];
    realPhotos.forEach((photo, index) => {
      const filename = `images/${photo.id}.${extensionFor(photo.type)}`;
      zip.file(filename, photo.blob);
      manifest.push({ id: photo.id, name: photo.name, createdAt: photo.createdAt, type: photo.type, file: filename });
      setProgress('正在整理备份', index / realPhotos.length * 55);
    });
    zip.file('manifest.json', JSON.stringify({ app: 'our-little-universe', version: 1, photos: manifest }));
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 1 } }, metadata => {
      setProgress('正在生成备份文件', 55 + metadata.percent * .45);
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `我们的小星球-备份-${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    showToast('备份已生成，请把它保存到可靠的位置');
  } catch (error) {
    console.error(error);
    showToast('备份失败，请检查手机剩余空间');
  } finally {
    setBusy(false);
    setTimeout(hideProgress, 500);
  }
}

async function restoreBackup(file) {
  if (!file || !window.JSZip) return;
  closeSettings();
  setBusy(true);
  const restored = [];
  let skipped = 0;
  try {
    setProgress('正在读取备份', 5);
    const zip = await JSZip.loadAsync(file);
    const manifestFile = zip.file('manifest.json');
    if (!manifestFile) throw new Error('备份中缺少 manifest.json');
    const manifest = JSON.parse(await manifestFile.async('string'));
    if (manifest.app !== 'our-little-universe' || !Array.isArray(manifest.photos)) throw new Error('不是有效的小星球备份');
    const existing = new Set(photos.filter(photo => !photo.demo).map(photo => photo.id));
    for (let i = 0; i < manifest.photos.length; i++) {
      const item = manifest.photos[i];
      setProgress(`正在恢复 ${i + 1} / ${manifest.photos.length}`, 10 + i / manifest.photos.length * 85);
      if (existing.has(item.id)) { skipped++; continue; }
      const entry = zip.file(item.file);
      if (!entry || typeof item.id !== 'string') { skipped++; continue; }
      const blob = await entry.async('blob');
      const typedBlob = blob.slice(0, blob.size, item.type || 'image/jpeg');
      const record = { id: item.id, name: String(item.name || '我们的回忆').slice(0, 100), createdAt: Number(item.createdAt) || Date.now(), type: typedBlob.type, blob: typedBlob };
      await savePhoto(record);
      restored.push({ ...record, url: URL.createObjectURL(typedBlob) });
    }
    if (restored.length) {
      const next = isDemo ? [] : photos.slice();
      next.push(...restored);
      next.sort((a, b) => a.createdAt - b.createdAt);
      localStorage.setItem('universe-demo-disabled', 'true');
      setPhotos(next, false);
    }
    setProgress('恢复完成', 100);
    showToast(skipped ? `已恢复 ${restored.length} 张，跳过 ${skipped} 张已有照片` : `已恢复 ${restored.length} 张照片`);
  } catch (error) {
    console.error(error);
    showToast('无法恢复：请选择由小星球导出的 ZIP 备份');
  } finally {
    setBusy(false);
    ui.restoreInput.value = '';
    setTimeout(hideProgress, 500);
    updateStorageInfo();
  }
}

async function updateStorageInfo() {
  if (!navigator.storage?.estimate) {
    ui.storageInfo.textContent = '照片不会上传到服务器，请定期导出备份。';
    return;
  }
  try {
    const [estimate, persisted] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted?.() || false]);
    const used = ((estimate.usage || 0) / 1024 / 1024).toFixed(1);
    const quota = ((estimate.quota || 0) / 1024 / 1024 / 1024).toFixed(1);
    ui.storageInfo.textContent = `已使用约 ${used} MB · 可用配额约 ${quota} GB${persisted ? ' · 已开启持久保存' : ''}`;
    ui.persistButton.textContent = persisted ? '浏览器已开启持久保存' : '请求浏览器持久保存';
    ui.persistButton.disabled = persisted;
  } catch {
    ui.storageInfo.textContent = '照片不会上传到服务器，请定期导出备份。';
  }
}

function updateAutoButton() {
  ui.rotateButton.setAttribute('aria-pressed', String(autoRotate));
  ui.rotateButton.querySelector('span').textContent = autoRotate ? '暂停旋转' : '继续旋转';
  ui.rotateIcon.setAttribute('href', autoRotate ? '#i-pause' : '#i-play');
}

function pointerDistance() {
  const values = [...pointers.values()];
  return values.length >= 2 ? Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y) : 0;
}

function bindSceneGestures() {
  const target = renderer.domElement;
  target.addEventListener('contextmenu', event => event.preventDefault());
  target.addEventListener('pointerdown', event => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    target.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      dragging = true;
      didDrag = false;
      pressedPhoto = event.target.closest('.photo-card')?.__photo || null;
      lastX = event.clientX;
      lastY = event.clientY;
      velocityX = velocityY = 0;
    } else if (pointers.size === 2) {
      pinchDistance = pointerDistance();
      pressedPhoto = null;
      didDrag = true;
    }
  });
  target.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      const nextDistance = pointerDistance();
      if (pinchDistance && nextDistance) {
        camera.position.z = THREE.MathUtils.clamp(camera.position.z * pinchDistance / nextDistance, radius * 1.75, radius * 4.5);
      }
      pinchDistance = nextDistance;
      didDrag = true;
      return;
    }
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) didDrag = true;
    yaw += dx * .005;
    pitch = THREE.MathUtils.clamp(pitch + dy * .004, -1.25, 1.25);
    velocityX = dx * .0007;
    velocityY = dy * .0005;
    lastX = event.clientX;
    lastY = event.clientY;
  });
  const endPointer = event => {
    const tappedPhoto = pointers.size === 1 && !didDrag ? pressedPhoto : null;
    if (pressedPhoto) suppressClickUntil = Date.now() + 160;
    pointers.delete(event.pointerId);
    if (didDrag) suppressClickUntil = Date.now() + 160;
    if (pointers.size === 1) {
      const remaining = [...pointers.values()][0];
      lastX = remaining.x;
      lastY = remaining.y;
      pinchDistance = 0;
    } else if (pointers.size === 0) {
      dragging = false;
      pinchDistance = 0;
      setTimeout(() => { didDrag = false; }, 180);
    }
    pressedPhoto = null;
    if (tappedPhoto && ui.viewer.hidden && ui.settings.hidden) openViewer(tappedPhoto);
  };
  target.addEventListener('pointerup', endPointer);
  target.addEventListener('pointercancel', endPointer);
  target.addEventListener('wheel', event => {
    event.preventDefault();
    camera.position.z = THREE.MathUtils.clamp(camera.position.z + event.deltaY * .3, radius * 1.75, radius * 4.5);
  }, { passive: false });
}

function animate(now) {
  const dt = Math.min(40, now - lastFrame);
  lastFrame = now;
  const overlayOpen = !ui.viewer.hidden || !ui.settings.hidden || !ui.confirm.hidden;
  if (!dragging && !overlayOpen && !busy) {
    if (autoRotate) yaw += dt * .000075;
    yaw += velocityX * dt;
    pitch = THREE.MathUtils.clamp(pitch + velocityY * dt, -1.25, 1.25);
    velocityX *= Math.pow(.94, dt / 16);
    velocityY *= Math.pow(.94, dt / 16);
  }
  sphere.rotation.set(pitch, yaw, 0, 'YXZ');
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

function bindInterface() {
  ui.importButton.addEventListener('click', choosePhotos);
  ui.emptyImport.addEventListener('click', choosePhotos);
  ui.photoInput.addEventListener('change', () => importPhotos(ui.photoInput.files));
  ui.rotateButton.addEventListener('click', () => {
    autoRotate = !autoRotate;
    localStorage.setItem('universe-auto-rotate', String(autoRotate));
    updateAutoButton();
  });
  ui.settingsButton.addEventListener('click', openSettings);
  ui.settingsClose.addEventListener('click', closeSettings);
  ui.settings.addEventListener('click', event => { if (event.target === ui.settings) closeSettings(); });
  ui.viewerClose.addEventListener('click', closeViewer);
  ui.deleteButton.addEventListener('click', removeSelectedPhoto);
  ui.confirmCancel.addEventListener('click', () => resolveConfirm(false));
  ui.confirmOk.addEventListener('click', () => resolveConfirm(true));
  ui.titleForm.addEventListener('submit', event => {
    event.preventDefault();
    const title = ui.titleInput.value.trim();
    if (!title) return;
    ui.title.textContent = title;
    localStorage.setItem('universe-title', title);
    document.title = title;
    showToast('星球名称已保存');
  });
  ui.installButton.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
    } else {
      showToast('iPhone 请用 Safari 的“分享 → 添加到主屏幕”；安卓可从浏览器菜单安装', 4500);
    }
  });
  ui.backupButton.addEventListener('click', backupPhotos);
  ui.restoreButton.addEventListener('click', () => { if (!busy) ui.restoreInput.click(); });
  ui.restoreInput.addEventListener('change', () => restoreBackup(ui.restoreInput.files[0]));
  ui.persistButton.addEventListener('click', async () => {
    if (!navigator.storage?.persist) { showToast('当前浏览器不支持此设置，请仍然定期备份'); return; }
    const granted = await navigator.storage.persist();
    showToast(granted ? '已请求浏览器保护这些照片' : '浏览器未开启持久保存，请定期备份');
    updateStorageInfo();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!ui.confirm.hidden) resolveConfirm(false);
    else if (!ui.viewer.hidden) closeViewer();
    else if (!ui.settings.hidden) closeSettings();
  });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
  });
  window.addEventListener('appinstalled', () => showToast('小星球已添加到桌面'));
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuildSphere, 140);
  });
  document.addEventListener('visibilitychange', () => { lastFrame = performance.now(); });
}

async function init() {
  const savedTitle = localStorage.getItem('universe-title');
  if (savedTitle) {
    ui.title.textContent = savedTitle;
    document.title = savedTitle;
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && localStorage.getItem('universe-auto-rotate') === null) autoRotate = false;
  updateAutoButton();
  bindSceneGestures();
  bindInterface();
  await loadSavedPhotos();
  requestAnimationFrame(animate);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => console.warn('离线缓存未启用：', error)));
  }
}

init();


