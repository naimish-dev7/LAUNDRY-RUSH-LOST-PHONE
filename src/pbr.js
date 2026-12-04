/**
3| * PBR material utilities, Box3 auto-normalization, rarity finishes,
4| * texture downscaling, shared geometry/material cloning, shadow controls,
5| * and procedural PBR bedroom wood floor textures for LAUNDRY RUSH: LOST PHONE.
6| */
7|
8|import * as THREE from "three";
9|
10|export const MAX_PIXEL_RATIO = 1.25;
11|
12|export function capRendererPixelRatio(renderer) {
13|  if (renderer && renderer.setPixelRatio) {
14|    const dpr = window.devicePixelRatio || 1;
15|    renderer.setPixelRatio(Math.min(dpr, MAX_PIXEL_RATIO));
16|  }
17|}
18|
19|export function downscaleTexture(texture) {
20|  if (!texture || !texture.image) return texture;
21|  const img = texture.image;
22|  const w = img.width || img.naturalWidth || 0;
23|  const h = img.height || img.naturalHeight || 0;
24|  if (w > 512 || h > 512) {
25|    const canvas = document.createElement("canvas");
26|    canvas.width = 512;
27|    canvas.height = 512;
28|    const ctx = canvas.getContext("2d");
29|    ctx.drawImage(img, 0, 0, 512, 512);
30|    texture.image = canvas;
31|    texture.needsUpdate = true;
32|  }
33|  return texture;
34|}
35|
36|export function processModelTextures(root) {
37|  root.traverse((obj) => {
38|    if (obj.isMesh && obj.material) {
39|      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
40|      mats.forEach((mat) => {
41|        if (mat.map) downscaleTexture(mat.map);
42|        if (mat.normalMap) downscaleTexture(mat.normalMap);
43|        if (mat.roughnessMap) downscaleTexture(mat.roughnessMap);
44|        if (mat.metalnessMap) downscaleTexture(mat.metalnessMap);
45|        if (mat.aoMap) downscaleTexture(mat.aoMap);
46|        if (mat.emissiveMap) downscaleTexture(mat.emissiveMap);
47|      });
48|    }
49|  });
50|}
51|
52|export const RARITY_TIERS = [
53|  {
54|    key: "common",
55|    name: "Common",
56|    subtitle: "Brushed Matte Titanium",
57|    colorHex: "#b8c0cc",
58|    badgeColor: "#94a3b8",
59|    weight: 42,
60|    rewardCents: 250,
61|  },
62|  {
63|    key: "rare",
64|    name: "Rare",
65|    subtitle: "Anodized Cobalt Blue",
66|    colorHex: "#2563eb",
67|    badgeColor: "#3b82f6",
68|    weight: 28,
69|    rewardCents: 550,
70|  },
71|  {
72|    key: "epic",
73|    name: "Epic",
74|    subtitle: "Iridescent Cyber Purple",
75|    colorHex: "#9333ea",
76|    badgeColor: "#c084fc",
77|    weight: 17,
78|    rewardCents: 1100,
79|  },
80|  {
81|    key: "legendary",
82|    name: "Legendary",
83|    subtitle: "24K Mirror Gold Clearcoat",
84|    colorHex: "#fbbf24",
85|    badgeColor: "#f59e0b",
86|    weight: 9,
87|    rewardCents: 2400,
88|  },
89|  {
90|    key: "mythic",
91|    name: "Mythic",
92|    subtitle: "Holographic Rainbow Iridescence",
93|    colorHex: "#ec4899",
94|    badgeColor: "#f472b6",
95|    weight: 4,
96|    rewardCents: 5000,
97|  },
98|];
99|
100|export function getRarityDef(key) {
101|  return RARITY_TIERS.find((r) => r.key === key) || RARITY_TIERS[0];
102|}
103|
104|export function rollRarity(roundNumber = 1) {
105|  const boost = Math.min(roundNumber - 1, 10) * 0.6;
106|  const weighted = RARITY_TIERS.map((r, idx) => ({
107|    tier: r,
108|    w: idx === 0 ? Math.max(20, r.weight - boost * 1.4) : r.weight + boost * (idx * 0.35),
109|  }));
110|  const total = weighted.reduce((sum, item) => sum + item.w, 0);
111|  let pick = Math.random() * total;
112|  for (const item of weighted) {
113|    pick -= item.w;
114|    if (pick <= 0) return item.tier;
115|  }
116|  return RARITY_TIERS[0];
117|}
118|
119|export function decimateGeometry(geo, gridSteps = 26) {
120|  const posAttr = geo.getAttribute("position");
121|  if (!posAttr) return geo;
122|
123|  const indexAttr = geo.getIndex();
124|  const triCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
125|  if (triCount <= 2400) return geo;
126|
127|  geo.computeBoundingBox();
128|  const box = geo.boundingBox;
129|  const size = new THREE.Vector3();
130|  box.getSize(size);
131|  const maxSpan = Math.max(size.x, size.y, size.z, 1e-5);
132|  const cellSize = maxSpan / gridSteps;
133|
134|  const normAttr = geo.getAttribute("normal");
135|  const uvAttr = geo.getAttribute("uv");
136|
137|  const cellMap = new Map();
138|  const vertToCell = new Int32Array(posAttr.count);
139|
140|  const cellAccPos = [];
141|  const cellAccNorm = [];
142|  const cellAccUv = [];
143|  const cellCounts = [];
144|
145|  for (let i = 0; i < posAttr.count; i++) {
146|    const x = posAttr.getX(i);
147|    const y = posAttr.getY(i);
148|    const z = posAttr.getZ(i);
149|
150|    const cx = Math.floor((x - box.min.x) / cellSize);
151|    const cy = Math.floor((y - box.min.y) / cellSize);
152|    const cz = Math.floor((z - box.min.z) / cellSize);
153|    const key = `${cx},${cy},${cz}`;
154|
155|    let cid = cellMap.get(key);
156|    if (cid === undefined) {
157|      cid = cellCounts.length;
158|      cellMap.set(key, cid);
159|      cellAccPos.push(x, y, z);
160|      if (normAttr) {
161|        cellAccNorm.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
162|      }
163|      if (uvAttr) {
164|        cellAccUv.push(uvAttr.getX(i), uvAttr.getY(i));
165|      }
166|      cellCounts.push(1);
167|    } else {
168|      const i3 = cid * 3;
169|      cellAccPos[i3] += x;
170|      cellAccPos[i3 + 1] += y;
171|      cellAccPos[i3 + 2] += z;
172|      if (normAttr) {
173|        cellAccNorm[i3] += normAttr.getX(i);
174|        cellAccNorm[i3 + 1] += normAttr.getY(i);
175|        cellAccNorm[i3 + 2] += normAttr.getZ(i);
176|      }
177|      if (uvAttr) {
178|        const i2 = cid * 2;
179|        cellAccUv[i2] += uvAttr.getX(i);
180|        cellAccUv[i2 + 1] += uvAttr.getY(i);
181|      }
182|      cellCounts[cid] += 1;
183|    }
184|    vertToCell[i] = cid;
185|  }
186|
187|  const uniqueCount = cellCounts.length;
188|  const newPos = new Float32Array(uniqueCount * 3);
189|  const newNorm = normAttr ? new Float32Array(uniqueCount * 3) : null;
190|  const newUv = uvAttr ? new Float32Array(uniqueCount * 2) : null;
191|
192|  for (let cid = 0; cid < uniqueCount; cid++) {
193|    const c = cellCounts[cid];
194|    const i3 = cid * 3;
195|    newPos[i3] = cellAccPos[i3] / c;
196|    newPos[i3 + 1] = cellAccPos[i3 + 1] / c;
197|    newPos[i3 + 2] = cellAccPos[i3 + 2] / c;
198|
199|    if (newNorm) {
200|      const nx = cellAccNorm[i3];
201|      const ny = cellAccNorm[i3 + 1];
202|      const nz = cellAccNorm[i3 + 2];
203|      const len = Math.hypot(nx, ny, nz) || 1;
204|      newNorm[i3] = nx / len;
205|      newNorm[i3 + 1] = ny / len;
206|      newNorm[i3 + 2] = nz / len;
207|    }
208|    if (newUv) {
209|      const i2 = cid * 2;
210|      newUv[i2] = cellAccUv[i2] / c;
211|      newUv[i2 + 1] = cellAccUv[i2 + 1] / c;
212|    }
213|  }
214|
215|  const newIndices = [];
216|  const totalIdx = indexAttr ? indexAttr.count : posAttr.count;
217|  for (let t = 0; t < totalIdx; t += 3) {
218|    const ia = indexAttr ? indexAttr.getX(t) : t;
219|    const ib = indexAttr ? indexAttr.getX(t + 1) : t + 1;
220|    const ic = indexAttr ? indexAttr.getX(t + 2) : t + 2;
221|    const ca = vertToCell[ia];
222|    const cb = vertToCell[ib];
223|    const cc = vertToCell[ic];
224|    if (ca !== cb && cb !== cc && ca !== cc) {
225|      newIndices.push(ca, cb, cc);
226|    }
227|  }
228|
229|  if (newIndices.length < 12) return geo;
230|
231|  const out = new THREE.BufferGeometry();
232|  out.setAttribute("position", new THREE.BufferAttribute(newPos, 3));
233|  if (newNorm) out.setAttribute("normal", new THREE.BufferAttribute(newNorm, 3));
234|  if (newUv) out.setAttribute("uv", new THREE.BufferAttribute(newUv, 2));
235|  out.setIndex(newIndices);
236|  if (!newNorm) out.computeVertexNormals();
237|  out.computeBoundingBox();
238|  out.computeBoundingSphere();
239|  return out;
240|}
241|
242|export function normalizeModel(gltf, targetSize = 1.0, options = {}) {
243|  const {
244|    castShadow = true,
245|    receiveShadow = true,
246|    groundAlign = false,
247|    gridSteps = 26,
248|    skipDecimate = false,
249|  } = options;
250|  const source = gltf.scene ? gltf.scene : gltf;
251|  const root = source.clone(true);
252|
253|  root.traverse((obj) => {
254|    if (obj.isMesh && obj.geometry && !skipDecimate) {
255|      obj.geometry = decimateGeometry(obj.geometry, gridSteps);
256|    }
257|  });
258|
259|  processModelTextures(root);
260|
261|  root.updateMatrixWorld(true);
262|  const box = new THREE.Box3().setFromObject(root);
263|  const size = new THREE.Vector3();
264|  const center = new THREE.Vector3();
265|  box.getSize(size);
266|  box.getCenter(center);
267|
268|  const maxDim = Math.max(size.x, size.y, size.z, 1e-5);
269|  const scale = targetSize / maxDim;
270|
271|  const wrapper = new THREE.Group();
272|  root.scale.multiplyScalar(scale);
273|  root.position.set(
274|    -center.x * scale,
275|    groundAlign ? -box.min.y * scale : -center.y * scale,
276|    -center.z * scale
277|  );
278|  wrapper.add(root);
279|  wrapper.updateMatrixWorld(true);
280|
281|  const finalBox = new THREE.Box3().setFromObject(wrapper);
282|  const finalSize = new THREE.Vector3();
283|  finalBox.getSize(finalSize);
284|
285|  const isSmallCloth = targetSize <= 0.55;
e286|
287|  let meshCount = 0;
288|  wrapper.traverse((obj) => {
289|    if (obj.isMesh) {
290|      meshCount += 1;
291|      if (isSmallCloth) {
292|        obj.castShadow = false;
293|        obj.receiveShadow = false;
294|      } else {
295|        obj.castShadow = castShadow;
296|        obj.receiveShadow = receiveShadow;
297|      }
298|      if (obj.material) {
299|        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
300|        mats.forEach((m) => {
301|          if ("transmission" in m && m.transmission > 0) {
302|            m.transmission = 0;
303|            m.opacity = Math.max(0.86, m.opacity ?? 1);
304|          }
305|          if (m.envMapIntensity !== undefined) {
306|            m.envMapIntensity = 1.1;
307|          }
308|          m.needsUpdate = true;
309|        });
310|      }
311|    }
312|  });
313|
314|  wrapper.userData.normalizedSize = finalSize;
315|  wrapper.userData.boundingRadius = finalSize.length() * 0.5;
316|  wrapper.userData.meshCount = meshCount;
317|  return wrapper;
318|}
319|
320|export function extractInstancedMeshData(normalizedRoot) {
321|  let firstMesh = null;
322|  let meshCount = 0;
323|  normalizedRoot.updateMatrixWorld(true);
324|  normalizedRoot.traverse((obj) => {
325|    if (obj.isMesh) {
326|      meshCount += 1;
327|      if (!firstMesh) firstMesh = obj;
328|    }
329|  });
330|  if (!firstMesh || meshCount !== 1 || Array.isArray(firstMesh.material)) {
331|    return null;
332|  }
333|  const bakedGeo = firstMesh.geometry.clone();
334|  bakedGeo.applyMatrix4(firstMesh.matrixWorld);
335|  bakedGeo.computeBoundingBox();
336|  bakedGeo.computeBoundingSphere();
337|
338|  const mat = firstMesh.material.clone();
339|  if (mat.color) mat.color.set("#ffffff");
340|  if ("sheen" in mat) {
341|    mat.sheen = Math.max(mat.sheen || 0, 0.55);
342|    mat.sheenRoughness = 0.6;
343|  }
344|  mat.needsUpdate = true;
345|
346|  return {
347|    geometry: bakedGeo,
348|    material: mat,
349|    normalizedSize: normalizedRoot.userData.normalizedSize,
350|  };
351|}
352|
353|export function cloneWithUniqueMaterials(normalizedRoot) {
354|  const clone = normalizedRoot.clone(true);
355|  clone.traverse((obj) => {
356|    if (obj.isMesh && obj.material) {
357|      if (Array.isArray(obj.material)) {
358|        obj.material = obj.material.map((m) => m.clone());
359|      } else {
360|        obj.material = obj.material.clone();
361|      }
362|    }
363|  });
364|  return clone;
365|}
366|
367|export function cloneSharedCloth(normalizedRoot) {
368|  const clone = normalizedRoot.clone(false);
369|  clone.children = normalizedRoot.children.map((child) => {
370|    if (child.isMesh) {
371|      const meshClone = child.clone(false);
372|      meshClone.geometry = child.geometry;
373|      meshClone.material = child.material;
374|      meshClone.castShadow = false;
375|      meshClone.receiveShadow = false;
376|      return meshClone;
377|    }
378|    return child.clone(true);
379|  });
380|  return clone;
381|}
382|
383|export function tintClothModel(clothObj, hexColor) {
384|  const tint = new THREE.Color(hexColor);
385|  const sheenTint = tint.clone().lerp(new THREE.Color("#ffffff"), 0.45);
386|
387|  clothObj.traverse((obj) => {
388|    if (!obj.isMesh || !obj.material) return;
389|    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
390|    mats.forEach((mat) => {
391|      if (mat.color) {
392|        if (mat.map) {
393|          mat.color.copy(tint).lerp(new THREE.Color("#ffffff"), 0.28);
394|        } else {
395|          mat.color.copy(tint);
396|        }
397|      }
398|      if ("sheen" in mat) {
399|        mat.sheen = Math.max(mat.sheen || 0, 0.72);
400|        mat.sheenRoughness = 0.55;
401|        if (mat.sheenColor) mat.sheenColor.copy(sheenTint);
402|      }
403|      mat.needsUpdate = true;
404|    });
405|  });
406|}
407|
408|export function applyPhoneRarity(phoneObj, rarityKey) {
409|  const animated = [];
410|  phoneObj.traverse((obj) => {
411|    if (!obj.isMesh || !obj.material) return;
412|    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
413|    const upgraded = mats.map((srcMat) => {
414|      const mat = srcMat.isMeshPhysicalMaterial
415|        ? srcMat.clone()
416|        : new THREE.MeshPhysicalMaterial({
417|            map: srcMat.map || null,
418|            normalMap: srcMat.normalMap || null,
419|            roughnessMap: srcMat.roughnessMap || null,
420|            metalnessMap: srcMat.metalnessMap || null,
421|            aoMap: srcMat.aoMap || null,
422|            color: srcMat.color ? srcMat.color.clone() : new THREE.Color("#ffffff"),
423|            roughness: srcMat.roughness ?? 0.35,
424|            metalness: srcMat.metalness ?? 0.6,
425|          });
426|
427|      mat.envMapIntensity = 1.45;
428|
429|      if (rarityKey === "common") {
430|        mat.color.lerp(new THREE.Color("#c5ccd6"), 0.65);
431|        mat.metalness = 0.86;
432|        mat.roughness = 0.34;
433|        mat.clearcoat = 0.1;
434|        mat.emissive = new THREE.Color("#1e293b");
435|        mat.emissiveIntensity = 0.08;
436|      } else if (rarityKey === "rare") {
437|        mat.color.lerp(new THREE.Color("#1d4ed8"), 0.78);
438|        mat.metalness = 0.9;
439|        mat.roughness = 0.2;
440|        mat.clearcoat = 0.75;
441|        mat.clearcoatRoughness = 0.12;
442|        mat.emissive = new THREE.Color("#0ea5e9");
443|        mat.emissiveIntensity = 0.32;
444|      } else if (rarityKey === "epic") {
445|        mat.color.lerp(new THREE.Color("#7e22ce"), 0.82);
446|        mat.metalness = 0.92;
447|        mat.roughness = 0.16;
448|        mat.clearcoat = 0.88;
449|        mat.iridescence = 0.95;
450|        mat.iridescenceIOR = 1.45;
451|        mat.iridescenceThicknessRange = [180, 520];
452|        mat.emissive = new THREE.Color("#a855f7");
453|        mat.emissiveIntensity = 0.45;
454|      } else if (rarityKey === "legendary") {
455|        mat.color.set("#facc15").lerp(new THREE.Color("#fde68a"), 0.25);
456|        mat.metalness = 0.98;
457|        mat.roughness = 0.08;
458|        mat.clearcoat = 1.0;
459|        mat.clearcoatRoughness = 0.04;
460|        mat.reflectivity = 1.0;
461|        mat.emissive = new THREE.Color("#f59e0b");
462|        mat.emissiveIntensity = 0.42;
463|      } else if (rarityKey === "mythic") {
464|        mat.color.set("#e2e8f0");
465|        mat.metalness = 0.95;
466|        mat.roughness = 0.07;
467|        mat.clearcoat = 1.0;
468|        mat.clearcoatRoughness = 0.03;
469|        mat.iridescence = 1.0;
470|        mat.iridescenceIOR = 1.8;
471|        mat.iridescenceThicknessRange = [120, 820];
472|        mat.emissive = new THREE.Color("#ec4899");
473|        mat.emissiveIntensity = 0.62;
474|      }
475|
476|      mat.needsUpdate = true;
477|      animated.push(mat);
478|      return mat;
479|    });
480|
481|    obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
482|  });
483|  return animated;
484|}
485|
486|export function updateRarityAnimation(materials, rarityKey, timeSec) {
487|  if (!materials || materials.length === 0) return;
488|  if (rarityKey === "rare") {
489|    const glow = 0.26 + Math.sin(timeSec * 2.8) * 0.08;
490|    for (const m of materials) m.emissiveIntensity = glow;
491|  } else if (rarityKey === "epic") {
492|    const pulse = 0.35 + Math.sin(timeSec * 4.2) * 0.22;
493|    for (const m of materials) m.emissiveIntensity = pulse;
494|  } else if (rarityKey === "legendary") {
495|    const shimmer = 0.32 + Math.sin(timeSec * 5.5) * 0.18;
496|    for (const m of materials) m.emissiveIntensity = shimmer;
497|  } else if (rarityKey === "mythic") {
498|    const hue = (timeSec * 0.28) % 1;
499|    for (const m of materials) {
500|      m.emissive.setHSL(hue, 0.92, 0.56);
501|      m.emissiveIntensity = 0.52 + Math.sin(timeSec * 4.8) * 0.2;
502|      m.iridescenceThicknessRange = [
503|        150 + Math.sin(timeSec * 2.5) * 60,
504|        620 + Math.cos(timeSec * 2.1) * 180,
505|      ];
506|    }
507|  }
508|}
509|
510|export function createWoodFloorTextures() {
511|  const size = 512;
512|  const colorCanvas = document.createElement("canvas");
513|  colorCanvas.width = size;
514|  colorCanvas.height = size;
515|  const cCtx = colorCanvas.getContext("2d");
516|
517|  const roughCanvas = document.createElement("canvas");
518|  roughCanvas.width = size;
519|  roughCanvas.height = size;
520|  const rCtx = roughCanvas.getContext("2d");
521|
522|  const bumpCanvas = document.createElement("canvas");
523|  bumpCanvas.width = size;
524|  bumpCanvas.height = size;
525|  const bCtx = bumpCanvas.getContext("2d");
526|
527|  const plankRows = 8;
528|  const plankH = size / plankRows;
529|
530|  for (let row = 0; row < plankRows; row++) {
531|    const y = row * plankH;
532|    const offset = (row % 2) * (size * 0.42) + (row % 3) * 44;
533|    const segments = [
534|      { x: 0, w: (offset % size) || size * 0.5 },
535|      { x: (offset % size) || size * 0.5, w: size - ((offset % size) || size * 0.5) },
536|    ];
537|
538|    segments.forEach((seg, idx) => {
539|      const toneShift = ((row * 17 + idx * 31) % 24) - 12;
540|      const r = 138 + toneShift;
541|      const g = 94 + Math.floor(toneShift * 0.75);
542|      const b = 58 + Math.floor(toneShift * 0.45);
543|      cCtx.fillStyle = `rgb(${r},${g},${b})`;
544|      cCtx.fillRect(seg.x, y, seg.w, plankH);
545|
546|      const roughVal = 115 + ((row * 19 + idx * 23) % 35);
547|      rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
548|      rCtx.fillRect(seg.x, y, seg.w, plankH);
549|
550|      bCtx.fillStyle = "rgb(148,148,148)";
551|      bCtx.fillRect(seg.x, y, seg.w, plankH);
552|
553|      for (let gLine = 0; gLine < 18; gLine++) {
554|        const gy = y + 3 + (gLine / 18) * (plankH - 6);
555|        const alpha = 0.04 + ((gLine * 7 + row) % 5) * 0.015;
556|        cCtx.strokeStyle = gLine % 2 === 0 ? `rgba(62,36,18,${alpha})` : `rgba(186,136,88,${alpha})`;
557|        cCtx.lineWidth = 1 + (gLine % 2);
558|        cCtx.beginPath();
559|        cCtx.moveTo(seg.x, gy);
560|        cCtx.bezierCurveTo(
561|          seg.x + seg.w * 0.33,
562|          gy + Math.sin(gLine + row) * 2.5,
563|          seg.x + seg.w * 0.66,
564|          gy - Math.cos(gLine + idx) * 2.5,
565|          seg.x + seg.w,
566|          gy
567|        );
568|        cCtx.stroke();
569|
570|        bCtx.strokeStyle = `rgba(110,110,110,0.22)`;
571|        bCtx.lineWidth = 1;
572|        bCtx.beginPath();
573|        bCtx.moveTo(seg.x, gy);
574|        bCtx.lineTo(seg.x + seg.w, gy);
575|        bCtx.stroke();
576|      }
577|
578|      cCtx.strokeStyle = "rgba(38, 22, 12, 0.75)";
579|      cCtx.lineWidth = 2;
580|      cCtx.strokeRect(seg.x + 0.5, y + 0.5, seg.w - 1, plankH - 1);
581|
582|      rCtx.fillStyle = "rgb(230,230,230)";
583|      rCtx.fillRect(seg.x, y, seg.w, 2);
584|      rCtx.fillRect(seg.x, y, 2, plankH);
585|
586|      bCtx.fillStyle = "rgb(45,45,45)";
587|      bCtx.fillRect(seg.x, y, seg.w, 2);
588|      bCtx.fillRect(seg.x, y, 2, plankH);
589|    });
590|  }
591|
592|  const setupRepeat = (tex, isSRGB) => {
593|    tex.wrapS = THREE.RepeatWrapping;
594|    tex.wrapT = THREE.RepeatWrapping;
595|    tex.repeat.set(6, 5);
596|    tex.anisotropy = 4;
597|    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
598|    return tex;
599|  };
600|
601|  return {
602|    map: setupRepeat(new THREE.CanvasTexture(colorCanvas), true),
603|    roughnessMap: setupRepeat(new THREE.CanvasTexture(roughCanvas), false),
604|    bumpMap: setupRepeat(new THREE.CanvasTexture(bumpCanvas), false),
605|  };
606|}
607|
608|export function createCoinTexture() {
609|  const size = 256;
610|  const canvas = document.createElement("canvas");
611|  canvas.width = size;
612|  canvas.height = size;
613|  const ctx = canvas.getContext("2d");
614|
615|  const grad = ctx.createRadialGradient(100, 90, 12, 128, 128, 124);
616|  grad.addColorStop(0, "#fff4b8");
617|  grad.addColorStop(0.55, "#f59e0b");
618|  grad.addColorStop(1, "#b45309");
619|  ctx.fillStyle = grad;
620|  ctx.fillRect(0, 0, size, size);
621|
622|  ctx.strokeStyle = "#fde68a";
623|  ctx.lineWidth = 10;
624|  ctx.beginPath();
625|  ctx.arc(128, 128, 108, 0, Math.PI * 2);
626|  ctx.stroke();
627|
628|  ctx.fillStyle = "#fef3c7";
629|  ctx.font = "bold 124px system-ui, sans-serif";
630|  ctx.textAlign = "center";
631|  ctx.textBaseline = "middle";
632|  ctx.fillText("$", 128, 134);
633|
634|  const tex = new THREE.CanvasTexture(canvas);
635|  tex.colorSpace = THREE.SRGBColorSpace;
636|  return tex;
637|}
