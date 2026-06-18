const form = document.querySelector("#uploadForm");
const imageInput = document.querySelector("#imageInput");
const uploadZone = document.querySelector("#uploadZone");
const uploadName = document.querySelector("#uploadName");
const previewWrap = document.querySelector("#imagePreviewWrap");
const imagePreview = document.querySelector("#imagePreview");
const generateButton = document.querySelector("#generateButton");
const downloadButton = document.querySelector("#downloadButton");
const statusPill = document.querySelector("#statusPill");
const messageBox = document.querySelector("#messageBox");
const statsRow = document.querySelector("#statsRow");
const modelTitle = document.querySelector("#modelTitle");
const canvas = document.querySelector("#modelCanvas");
const canvasEmpty = document.querySelector("#canvasEmpty");

const detailInput = document.querySelector("#detailInput");
const depthInput = document.querySelector("#depthInput");
const smoothingInput = document.querySelector("#smoothingInput");
const baseInput = document.querySelector("#baseInput");
const invertInput = document.querySelector("#invertInput");

const detailValue = document.querySelector("#detailValue");
const depthValue = document.querySelector("#depthValue");
const smoothingValue = document.querySelector("#smoothingValue");
const baseValue = document.querySelector("#baseValue");

const gl = canvas.getContext("webgl", { antialias: true });
const maxUploadBytes = 50 * 1024 * 1024;
const allowedExtensions = [".png", ".jpg", ".jpeg", ".webp", ".bmp"];

let previewUrl = null;
let selectedFile = null;
let mesh = null;
let programInfo = null;
let orbit = {
  yaw: -0.65,
  pitch: 0.55,
  distance: 4,
  target: [0, 0, 0],
  radius: 1,
};
let dragState = null;

function setStatus(message, mode = "ready") {
  statusPill.textContent = message;
  statusPill.dataset.mode = mode;
}

function showMessage(message, mode = "ready") {
  messageBox.textContent = message;
  messageBox.dataset.mode = mode;
  messageBox.hidden = false;
}

function clearMessage() {
  messageBox.textContent = "";
  messageBox.hidden = true;
}

function syncOutputs() {
  detailValue.value = detailInput.value;
  depthValue.value = Number(depthInput.value).toFixed(2);
  smoothingValue.value = smoothingInput.value;
  baseValue.value = Number(baseInput.value).toFixed(2);
}

function setDownload(url) {
  if (!url) {
    downloadButton.href = "#";
    downloadButton.classList.add("disabled");
    downloadButton.setAttribute("aria-disabled", "true");
    return;
  }

  downloadButton.href = url;
  downloadButton.classList.remove("disabled");
  downloadButton.setAttribute("aria-disabled", "false");
}

function updatePreview(file) {
  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
  }

  previewUrl = URL.createObjectURL(file);
  imagePreview.src = previewUrl;
  previewWrap.hidden = false;
  uploadName.textContent = file.name;
  setDownload(null);
  clearMessage();
}

function handleFiles(files) {
  const file = files && files[0];
  if (!file) return;

  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!allowedExtensions.includes(extension)) {
    selectedFile = null;
    imageInput.value = "";
    previewWrap.hidden = true;
    uploadName.textContent = "Use PNG, JPG, WEBP, or BMP";
    setStatus("Choose image", "error");
    showMessage("This file type is not supported. Please choose a PNG, JPG, WEBP, or BMP image.", "error");
    return;
  }

  if (file.size > maxUploadBytes) {
    selectedFile = null;
    imageInput.value = "";
    previewWrap.hidden = true;
    uploadName.textContent = "Image is too large";
    setStatus("Choose smaller image", "error");
    showMessage("This image is too large. Please choose an image under 50 MB.", "error");
    return;
  }

  selectedFile = file;
  updatePreview(file);
}

async function readApiResponse(response) {
  const text = await response.text();
  let payload = {};

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch (_error) {
      if (!response.ok) {
        throw new Error(`Server returned ${response.status}. Restart the Flask server and try again.`);
      }
      throw new Error("The server returned an unreadable response.");
    }
  }

  if (!response.ok) {
    throw new Error(payload.error || `Server returned ${response.status}.`);
  }

  return payload;
}

["input", "change"].forEach((eventName) => {
  detailInput.addEventListener(eventName, syncOutputs);
  depthInput.addEventListener(eventName, syncOutputs);
  smoothingInput.addEventListener(eventName, syncOutputs);
  baseInput.addEventListener(eventName, syncOutputs);
});

imageInput.addEventListener("change", () => handleFiles(imageInput.files));

uploadZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  uploadZone.classList.add("dragging");
});

uploadZone.addEventListener("dragleave", () => {
  uploadZone.classList.remove("dragging");
});

uploadZone.addEventListener("drop", (event) => {
  event.preventDefault();
  uploadZone.classList.remove("dragging");
  handleFiles(event.dataTransfer.files);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!selectedFile) {
    setStatus("Choose image", "error");
    showMessage("Choose an image first, then click Generate Model.", "error");
    return;
  }

  const body = new FormData();
  body.append("image", selectedFile);
  body.append("detail", detailInput.value);
  body.append("depth", depthInput.value);
  body.append("smoothing", smoothingInput.value);
  body.append("baseThickness", baseInput.value);
  body.append("invert", invertInput.checked ? "true" : "false");

  generateButton.disabled = true;
  setStatus("Generating", "busy");
  modelTitle.textContent = "Generating model";
  showMessage("Generating your OBJ model. This can take a few seconds for larger images.", "busy");
  setDownload(null);

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      body,
    });
    const payload = await readApiResponse(response);

    if (!payload.obj || !payload.stats || !payload.downloadUrl) {
      throw new Error("The server did not return a complete model.");
    }

    loadObj(payload.obj);
    setDownload(payload.downloadUrl);
    updateStats(payload.stats);
    modelTitle.textContent = payload.filename;
    canvasEmpty.hidden = true;
    setStatus("Complete", "ready");
    showMessage("Model generated. You can preview it here and download the OBJ file.", "ready");
  } catch (error) {
    console.error(error);
    setStatus("Error", "error");
    modelTitle.textContent = "Could not generate model";
    showMessage(error.message || "Something went wrong while generating the model.", "error");
  } finally {
    generateButton.disabled = false;
  }
});

function updateStats(stats) {
  statsRow.innerHTML = "";
  const items = [
    `${stats.vertices.toLocaleString()} vertices`,
    `${stats.faces.toLocaleString()} faces`,
    `${stats.columns} x ${stats.rows}`,
  ];

  for (const item of items) {
    const span = document.createElement("span");
    span.textContent = item;
    statsRow.appendChild(span);
  }
}

function createShader(glContext, type, source) {
  const shader = glContext.createShader(type);
  glContext.shaderSource(shader, source);
  glContext.compileShader(shader);

  if (!glContext.getShaderParameter(shader, glContext.COMPILE_STATUS)) {
    const message = glContext.getShaderInfoLog(shader);
    glContext.deleteShader(shader);
    throw new Error(message);
  }

  return shader;
}

function createProgram(glContext, vertexSource, fragmentSource) {
  const vertexShader = createShader(glContext, glContext.VERTEX_SHADER, vertexSource);
  const fragmentShader = createShader(glContext, glContext.FRAGMENT_SHADER, fragmentSource);
  const program = glContext.createProgram();
  glContext.attachShader(program, vertexShader);
  glContext.attachShader(program, fragmentShader);
  glContext.linkProgram(program);

  if (!glContext.getProgramParameter(program, glContext.LINK_STATUS)) {
    const message = glContext.getProgramInfoLog(program);
    glContext.deleteProgram(program);
    throw new Error(message);
  }

  return program;
}

function setupWebgl() {
  if (!gl) {
    modelTitle.textContent = "WebGL is not available in this browser";
    return null;
  }

  const vertexSource = `
    attribute vec3 a_position;
    attribute vec3 a_normal;
    attribute float a_height;

    uniform mat4 u_mvp;

    varying vec3 v_normal;
    varying float v_height;

    void main() {
      v_normal = a_normal;
      v_height = a_height;
      gl_Position = u_mvp * vec4(a_position, 1.0);
    }
  `;

  const fragmentSource = `
    precision mediump float;

    varying vec3 v_normal;
    varying float v_height;

    void main() {
      vec3 lowColor = vec3(0.08, 0.39, 0.35);
      vec3 highColor = vec3(0.98, 0.74, 0.30);
      vec3 sideColor = vec3(0.86, 0.36, 0.27);
      vec3 light = normalize(vec3(-0.35, 0.85, 0.38));
      vec3 normal = normalize(v_normal);
      float diffuse = max(dot(normal, light), 0.0);
      float ambient = 0.32;
      vec3 reliefColor = mix(lowColor, highColor, clamp(v_height, 0.0, 1.0));
      vec3 color = mix(sideColor, reliefColor, smoothstep(0.08, 0.35, normal.y));
      gl_FragColor = vec4(color * (ambient + diffuse * 0.78), 1.0);
    }
  `;

  const program = createProgram(gl, vertexSource, fragmentSource);
  return {
    program,
    attributes: {
      position: gl.getAttribLocation(program, "a_position"),
      normal: gl.getAttribLocation(program, "a_normal"),
      height: gl.getAttribLocation(program, "a_height"),
    },
    uniforms: {
      mvp: gl.getUniformLocation(program, "u_mvp"),
    },
  };
}

function parseObj(objText) {
  const sourceVertices = [];
  const triangles = [];
  const lines = objText.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const parts = trimmed.split(/\s+/);
    if (parts[0] === "v") {
      sourceVertices.push(parts.slice(1, 4).map(Number));
    }

    if (parts[0] === "f") {
      const indices = parts.slice(1).map((part) => {
        const raw = Number.parseInt(part.split("/")[0], 10);
        return raw < 0 ? sourceVertices.length + raw : raw - 1;
      });

      for (let i = 1; i < indices.length - 1; i += 1) {
        triangles.push([indices[0], indices[i], indices[i + 1]]);
      }
    }
  }

  return { sourceVertices, triangles };
}

function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1;
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function loadObj(objText) {
  if (!programInfo) return;

  const { sourceVertices, triangles } = parseObj(objText);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];

  for (const vertex of sourceVertices) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], vertex[axis]);
      max[axis] = Math.max(max[axis], vertex[axis]);
    }
  }

  const positions = [];
  const normals = [];
  const heights = [];
  const minHeight = min[1];
  const heightRange = Math.max(max[1] - min[1], 0.0001);

  for (const triangle of triangles) {
    const a = sourceVertices[triangle[0]];
    const b = sourceVertices[triangle[1]];
    const c = sourceVertices[triangle[2]];
    const normal = normalize(cross(subtract(b, a), subtract(c, a)));

    for (const vertex of [a, b, c]) {
      positions.push(vertex[0], vertex[1], vertex[2]);
      normals.push(normal[0], normal[1], normal[2]);
      heights.push((vertex[1] - minHeight) / heightRange);
    }
  }

  const center = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  const radius = Math.max(
    Math.hypot(max[0] - center[0], max[1] - center[1], max[2] - center[2]),
    0.5
  );

  orbit.target = center;
  orbit.radius = radius;
  orbit.distance = radius * 3.0;

  if (mesh) {
    gl.deleteBuffer(mesh.positionBuffer);
    gl.deleteBuffer(mesh.normalBuffer);
    gl.deleteBuffer(mesh.heightBuffer);
  }

  mesh = {
    count: positions.length / 3,
    positionBuffer: makeBuffer(new Float32Array(positions), 3),
    normalBuffer: makeBuffer(new Float32Array(normals), 3),
    heightBuffer: makeBuffer(new Float32Array(heights), 1),
  };
}

function makeBuffer(data, size) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  buffer.size = size;
  return buffer;
}

function bindAttribute(buffer, location) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, buffer.size, gl.FLOAT, false, 0, 0);
}

function resizeCanvasToDisplaySize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function perspective(fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);

  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0,
  ];
}

function lookAt(eye, target, up) {
  const zAxis = normalize(subtract(eye, target));
  const xAxis = normalize(cross(up, zAxis));
  const yAxis = cross(zAxis, xAxis);

  return [
    xAxis[0], yAxis[0], zAxis[0], 0,
    xAxis[1], yAxis[1], zAxis[1], 0,
    xAxis[2], yAxis[2], zAxis[2], 0,
    -dot(xAxis, eye), -dot(yAxis, eye), -dot(zAxis, eye), 1,
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function multiply(a, b) {
  const output = new Array(16).fill(0);

  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      for (let i = 0; i < 4; i += 1) {
        output[column * 4 + row] += a[i * 4 + row] * b[column * 4 + i];
      }
    }
  }

  return output;
}

function render() {
  if (!gl || !programInfo) return;

  resizeCanvasToDisplaySize();
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(0.086, 0.125, 0.114, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  if (mesh) {
    const aspect = canvas.width / canvas.height;
    const near = Math.max(0.01, orbit.radius / 100);
    const far = orbit.radius * 12;
    const projection = perspective(Math.PI / 4, aspect, near, far);
    const pitch = Math.max(-1.25, Math.min(1.25, orbit.pitch));
    const cp = Math.cos(pitch);
    const eye = [
      orbit.target[0] + orbit.distance * cp * Math.sin(orbit.yaw),
      orbit.target[1] + orbit.distance * Math.sin(pitch),
      orbit.target[2] + orbit.distance * cp * Math.cos(orbit.yaw),
    ];
    const view = lookAt(eye, orbit.target, [0, 1, 0]);
    const mvp = multiply(projection, view);

    gl.useProgram(programInfo.program);
    gl.uniformMatrix4fv(programInfo.uniforms.mvp, false, new Float32Array(mvp));
    bindAttribute(mesh.positionBuffer, programInfo.attributes.position);
    bindAttribute(mesh.normalBuffer, programInfo.attributes.normal);
    bindAttribute(mesh.heightBuffer, programInfo.attributes.height);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  requestAnimationFrame(render);
}

canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  dragState = {
    x: event.clientX,
    y: event.clientY,
    yaw: orbit.yaw,
    pitch: orbit.pitch,
  };
});

canvas.addEventListener("pointermove", (event) => {
  if (!dragState) return;
  const dx = event.clientX - dragState.x;
  const dy = event.clientY - dragState.y;
  orbit.yaw = dragState.yaw + dx * 0.008;
  orbit.pitch = Math.max(-1.25, Math.min(1.25, dragState.pitch + dy * 0.008));
});

canvas.addEventListener("pointerup", () => {
  dragState = null;
});

canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const factor = event.deltaY > 0 ? 1.08 : 0.92;
  orbit.distance = Math.max(orbit.radius * 1.2, Math.min(orbit.radius * 8, orbit.distance * factor));
}, { passive: false });

syncOutputs();
programInfo = setupWebgl();
setDownload(null);
requestAnimationFrame(render);
