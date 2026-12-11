const imageInput = document.getElementById("imageInput");
const fileName = document.getElementById("fileName");
const startButton = document.getElementById("startButton");
const columnsSelect = document.getElementById("columns");
const rowsSelect = document.getElementById("rows");
const canvas = document.getElementById("samplingCanvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const canvasArea = document.getElementById("canvasArea");
const emptyMessage = document.getElementById("emptyMessage");
const selectionText = document.getElementById("selectionText");
const gridInfo = document.getElementById("gridInfo");
const levelsSelect = document.getElementById("levels");
const quantContent = document.getElementById("quantContent");
const inputR = document.getElementById("inputR");
const inputG = document.getElementById("inputG");
const inputB = document.getElementById("inputB");
const encodeButton = document.getElementById("encodeButton");
const encodeMessage = document.getElementById("encodeMessage");
const binaryResult = document.getElementById("binaryResult");

let sourceImage = null;
let sourceCanvas = document.createElement("canvas");
let sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
let sampled = false;
let selectedCell = null;
let currentQuantized = null;
let displayScale = 1;
let canvasCssWidth = 0;
let canvasCssHeight = 0;
let imagePixels = null;
let cellColors = [];

imageInput.addEventListener("change", () => {
  const file = imageInput.files && imageInput.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    alert("画像ファイルを選択してください。");
    imageInput.value = "";
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    sourceImage = img;
    fileName.textContent = file.name;
    startButton.disabled = false;
    sampled = false;
    selectedCell = null;
    canvas.hidden = true;
    emptyMessage.hidden = false;
    canvasArea.classList.add("empty");
    selectionText.textContent = "画像を読み込みました。「標本化スタート」を押してください。";
    gridInfo.textContent = "";
    resetQuantization();
    URL.revokeObjectURL(url);
  };
  img.onerror = () => {
    alert("画像を読み込めませんでした。別の画像を選択してください。");
    URL.revokeObjectURL(url);
  };
  img.src = url;
});

startButton.addEventListener("click", startSampling);
columnsSelect.addEventListener("change", invalidateSampling);
rowsSelect.addEventListener("change", invalidateSampling);
levelsSelect.addEventListener("change", updateQuantization);
canvas.addEventListener("click", selectPixel);
encodeButton.addEventListener("click", convertToBinary);

function invalidateSampling() {
  if (!sourceImage) return;
  sampled = false;
  selectedCell = null;
  canvas.hidden = true;
  emptyMessage.hidden = false;
  canvasArea.classList.add("empty");
  selectionText.textContent = "画素数を変更しました。「標本化スタート」を押してください。";
  resetQuantization();
}

function startSampling() {
  if (!sourceImage) return;
  const cols = Number(columnsSelect.value);
  const rows = Number(rowsSelect.value);

  // 元画像の縦横比を保ったまま、表示サイズを決める
  const maxWidth = 850;
  const maxHeight = 560;
  const ratio = Math.min(maxWidth / sourceImage.naturalWidth, maxHeight / sourceImage.naturalHeight, 1);
  const imageWidth = Math.max(1, Math.round(sourceImage.naturalWidth * ratio));
  const imageHeight = Math.max(1, Math.round(sourceImage.naturalHeight * ratio));

  sourceCanvas.width = imageWidth;
  sourceCanvas.height = imageHeight;
  sourceCtx.clearRect(0, 0, imageWidth, imageHeight);
  sourceCtx.drawImage(sourceImage, 0, 0, imageWidth, imageHeight);
  imagePixels = sourceCtx.getImageData(0, 0, imageWidth, imageHeight);
  cellColors = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => getCellAverage(col, row))
  );

  // 番号用の余白はキャンバスの外側にだけ設け、画像領域は格子で端まで分割する
  const left = 38, top = 30, right = 8, bottom = 8;
  const cellW = imageWidth / cols;
  const cellH = imageHeight / rows;
  canvas.width = Math.round(left + imageWidth + right);
  canvas.height = Math.round(top + imageHeight + bottom);
  canvasCssWidth = canvas.width;
  canvasCssHeight = canvas.height;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 画像領域は、各マスの代表色で塗りつぶして表示する。

  // 列番号は画像の上、行番号は画像の左に表示
  ctx.fillStyle = "#43546a";
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let c = 0; c < cols; c++) {
    ctx.fillText(String(c + 1), left + (c + 0.5) * cellW, top / 2);
  }
  ctx.textAlign = "right";
  for (let r = 0; r < rows; r++) {
    ctx.fillText(String(r + 1), left - 9, top + (r + 0.5) * cellH);
  }

  // 画像の端から端まで格子線を重ねる
  ctx.beginPath();
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    const x = left + c * cellW;
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + imageHeight);
  }
  for (let r = 0; r <= rows; r++) {
    const y = top + r * cellH;
    ctx.moveTo(left, y);
    ctx.lineTo(left + imageWidth, y);
  }
  ctx.stroke();

  sampled = true;
  selectedCell = null;
  drawSamplingCanvas();
  canvas.hidden = false;
  emptyMessage.hidden = true;
  canvasArea.classList.remove("empty");
  canvas.style.width = `min(100%, ${canvas.width}px)`;
  gridInfo.textContent = `${cols}列 × ${rows}行`;
  selectionText.textContent = "マス目をクリックして画素を選択してください。";
  levelsSelect.disabled = false;
  resetQuantization();
}

function selectPixel(event) {
  if (!sampled) return;
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (canvas.width / rect.width);
  const y = (event.clientY - rect.top) * (canvas.height / rect.height);
  const cols = Number(columnsSelect.value);
  const rows = Number(rowsSelect.value);
  const left = 38, top = 30;
  const imageWidth = sourceCanvas.width;
  const imageHeight = sourceCanvas.height;

  if (x < left || x >= left + imageWidth || y < top || y >= top + imageHeight) return;
  const col = Math.min(cols - 1, Math.floor((x - left) / (imageWidth / cols)));
  const row = Math.min(rows - 1, Math.floor((y - top) / (imageHeight / rows)));
  selectedCell = { col, row };
  drawSamplingCanvas();
  selectionText.textContent = `選択中：横 ${col + 1} 列・縦 ${row + 1} 行`;
  updateQuantization();
}

function drawSamplingCanvas() {
  const cols = Number(columnsSelect.value);
  const rows = Number(rowsSelect.value);
  const left = 38, top = 30, imageWidth = sourceCanvas.width, imageHeight = sourceCanvas.height;
  const cellW = imageWidth / cols, cellH = imageHeight / rows;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 各マスを代表色1色で塗りつぶす（元画像の細かな色はマス内に残さない）
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const color = cellColors[r][c];
      ctx.fillStyle = rgbToHex(color);
      ctx.fillRect(
        left + c * cellW,
        top + r * cellH,
        Math.ceil(cellW),
        Math.ceil(cellH)
      );
    }
  }

  ctx.fillStyle = "#43546a";
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let c = 0; c < cols; c++) ctx.fillText(String(c + 1), left + (c + 0.5) * cellW, top / 2);
  ctx.textAlign = "right";
  for (let r = 0; r < rows; r++) ctx.fillText(String(r + 1), left - 9, top + (r + 0.5) * cellH);

  ctx.beginPath(); ctx.strokeStyle = "#000000"; ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) { const xx = left + c * cellW; ctx.moveTo(xx, top); ctx.lineTo(xx, top + imageHeight); }
  for (let r = 0; r <= rows; r++) { const yy = top + r * cellH; ctx.moveTo(left, yy); ctx.lineTo(left + imageWidth, yy); }
  ctx.stroke();

  if (selectedCell) {
    const sx = left + selectedCell.col * cellW;
    const sy = top + selectedCell.row * cellH;
    ctx.fillStyle = "rgba(255, 230, 60, 0.18)";
    ctx.fillRect(sx, sy, cellW, cellH);
    ctx.strokeStyle = "#ffcf24";
    ctx.lineWidth = 3;
    ctx.strokeRect(sx + 1.5, sy + 1.5, Math.max(0, cellW - 3), Math.max(0, cellH - 3));
  }
}

function getCellAverage(col, row) {
  // 1マス内で最も多く現れる色を、そのマスを代表する色として採用する。
  // 写真の微妙な色差で別々の色になりすぎないよう、RGBを各成分4ビット相当にまとめて集計する。
  const cols = Number(columnsSelect.value);
  const rows = Number(rowsSelect.value);
  const x0 = Math.floor(col * sourceCanvas.width / cols);
  const x1 = Math.max(x0 + 1, Math.floor((col + 1) * sourceCanvas.width / cols));
  const y0 = Math.floor(row * sourceCanvas.height / rows);
  const y1 = Math.max(y0 + 1, Math.floor((row + 1) * sourceCanvas.height / rows));

  const histogram = new Map();
  for (let y = y0; y < Math.min(y1, sourceCanvas.height); y++) {
    for (let x = x0; x < Math.min(x1, sourceCanvas.width); x++) {
      const index = (y * sourceCanvas.width + x) * 4;
      const r = imagePixels.data[index];
      const g = imagePixels.data[index + 1];
      const b = imagePixels.data[index + 2];

      // 0～255を16段階にまとめ、同系色を同じ色グループとして扱う
      const qr = Math.round(r / 17);
      const qg = Math.round(g / 17);
      const qb = Math.round(b / 17);
      const key = `${qr},${qg},${qb}`;
      const item = histogram.get(key) || { count: 0, r: 0, g: 0, b: 0 };
      item.count++;
      item.r += r;
      item.g += g;
      item.b += b;
      histogram.set(key, item);
    }
  }

  let dominant = null;
  for (const item of histogram.values()) {
    if (!dominant || item.count > dominant.count) dominant = item;
  }

  if (!dominant) return { r: 0, g: 0, b: 0 };
  return {
    r: Math.round(dominant.r / dominant.count),
    g: Math.round(dominant.g / dominant.count),
    b: Math.round(dominant.b / dominant.count)
  };
}

function quantize(value, levels) {
  if (levels >= 256) return value;
  const step = 255 / (levels - 1);
  return Math.max(0, Math.min(255, Math.round(value / step) * step));
}

function updateQuantization() {
  if (!selectedCell) return;
  const original = getCellAverage(selectedCell.col, selectedCell.row);
  const levels = Number(levelsSelect.value);
  const quantized = {
    r: Math.round(quantize(original.r, levels)),
    g: Math.round(quantize(original.g, levels)),
    b: Math.round(quantize(original.b, levels))
  };
  currentQuantized = quantized;
  const quantizedHex = rgbToHex(quantized);
  quantContent.className = "quantized-panel";
  quantContent.innerHTML = `
    <h3>量子化後</h3>
    <div class="quantized-row"><span class="channel red">R</span><strong>${quantized.r}</strong></div>
    <div class="quantized-row"><span class="channel green">G</span><strong>${quantized.g}</strong></div>
    <div class="quantized-row"><span class="channel blue">B</span><strong>${quantized.b}</strong></div>
    <div class="color-preview" style="background:${quantizedHex}"></div>`;
  [inputR, inputG, inputB].forEach(input => input.disabled = false);
  inputR.value = quantized.r;
  inputG.value = quantized.g;
  inputB.value = quantized.b;
  encodeButton.disabled = false;
  encodeMessage.textContent = "量子化後の値が入力されています。必要に応じて変更して変換できます。";
  binaryResult.hidden = true;
}

function resetQuantization() {
  currentQuantized = null;
  levelsSelect.disabled = !sampled;
  quantContent.className = "data-grid muted-box";
  quantContent.innerHTML = '<p class="placeholder">標本化した画像から画素を1つ選択してください。</p>';
  [inputR, inputG, inputB].forEach(input => { input.value = ""; input.disabled = true; });
  encodeButton.disabled = true;
  encodeMessage.textContent = "画素を選択すると、量子化後の数値を入力できます。";
  binaryResult.hidden = true;
}

function convertToBinary() {
  const values = [inputR, inputG, inputB].map(input => Number(input.value));
  const inputs = [inputR, inputG, inputB];
  if (inputs.some((input, i) => input.value.trim() === "" || !Number.isInteger(values[i]) || values[i] < 0 || values[i] > 255)) {
    encodeMessage.textContent = "R・G・Bには、それぞれ0～255の整数を入力してください。";
    encodeMessage.style.color = "#c0392b";
    binaryResult.hidden = true;
    return;
  }
  encodeMessage.textContent = "各成分を8ビットの2進数に変換しました。";
  encodeMessage.style.color = "";
  const binaries = values.map(value => value.toString(2).padStart(8, "0"));
  document.getElementById("binaryR").textContent = binaries[0];
  document.getElementById("binaryG").textContent = binaries[1];
  document.getElementById("binaryB").textContent = binaries[2];
  document.getElementById("binaryCombined").textContent = binaries.join(" ");
  binaryResult.hidden = false;
}

function rgbToHex(rgb) {
  return "#" + [rgb.r, rgb.g, rgb.b].map(value => value.toString(16).padStart(2, "0")).join("");
}
