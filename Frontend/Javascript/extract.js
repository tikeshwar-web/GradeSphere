/* Turns a marksheet file (photo or PDF) into positioned words. Runs in the browser:
   the file is never uploaded. The two libraries are downloaded from jsDelivr on first use. */
(function () {
  "use strict";
  const CDN = "https://cdn.jsdelivr.net/npm/";
  const LIBS = {
    tesseract: [CDN + "tesseract.js@5.1.1/dist/tesseract.min.js", "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"],
    pdf: [CDN + "pdfjs-dist@3.11.174/build/pdf.min.js", "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e"],
  };
  const MAX_BYTES = 15 * 1024 * 1024;
  /* A small file can unpack into a huge picture and crash the tab. */
  const MAX_PIXELS = 80e6;
  /* Two readings at different settings: each catches digits the other misses. */
  const PASSES = [
    { width: 2200, C: 20 },
    { width: 2500, C: 14 },
  ];
  const SHARP = [
    { width: 2200, C: 12, sharp: 2 },
    { width: 1800, C: 14, sharp: 3 },
  ];

  const loaded = {};
  function load(name) {
    if (!loaded[name])
      loaded[name] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        const [src, integrity] = LIBS[name];
        Object.assign(s, { src, integrity, crossOrigin: "anonymous" });
        s.onload = resolve;
        s.onerror = () => {
          delete loaded[name];
          s.remove();
          reject(new Error("Could not download the reader. Check your internet connection."));
        };
        document.head.appendChild(s);
      });
    return loaded[name];
  }

  const pause = () => new Promise((r) => setTimeout(r, 30));

  /* The source (an image or canvas) at the given width, rotated clockwise by angle. */
  function grayOf(source, width, angle) {
    const height = Math.round((source.height * width) / source.width);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#c8c8c8";
    ctx.fillRect(0, 0, width, height);
    ctx.translate(width / 2, height / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.drawImage(source, -width / 2, -height / 2, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const gray = new Uint8Array(width * height);
    for (let i = 0; i < gray.length; i++)
      gray[i] = (rgba[4 * i] * 299 + rgba[4 * i + 1] * 587 + rgba[4 * i + 2] * 114) / 1000;
    return { gray, width, height };
  }

  function canvasOf(gray, width, height) {
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const image = new ImageData(width, height);
    for (let i = 0; i < gray.length; i++) image.data.set([gray[i], gray[i], gray[i], 255], 4 * i);
    canvas.getContext("2d").putImageData(image, 0, 0);
    return canvas;
  }

  const FIELDS = ["credits", "intMax", "int", "extMax", "extMin", "ext", "total", "gp", "gpv"];

  /* One rectangle of the page, enlarged. */
  function crop(page, x0, y0, x1, y1, scale) {
    const canvas = Object.assign(document.createElement("canvas"), {
      width: Math.round((x1 - x0) * scale),
      height: Math.round((y1 - y0) * scale),
    });
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(page, x0, y0, x1 - x0, y1 - y0, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  const gradeFor = (total, max, practical) => {
    const band = Grading.TABLES[(practical ? "PR" : "TH") + max].bands.find((b) => total >= b.min);
    return band ? band.gp : 0;
  };

  /* Reading a whole page at once drops or garbles small digits, so read every cell again. */
  async function readCells(workers, result, page, width, progress, kind) {
    const at = (v) => v * width;
    const readRow = async (worker, row) => {
      const read = async (canvas) => (await worker.recognize(canvas)).data;
      const cells = {};
      await worker.setParameters({ tessedit_pageseg_mode: "7", tessedit_char_whitelist: "0123456789." });
      for (const field of kind === "scheme" ? Scheme.FIELDS : FIELDS) {
        if (row.x[field] === undefined) continue;
        cells[field] = [];
        for (const scale of [2, 3]) {
          const x = at(row.x[field]), y = at(row.pos), w = width * 0.0136, h = width * 0.0086;
          cells[field].push((await read(crop(page, x - w, y - h, x + w, y + h, scale))).text.trim());
        }
      }
      let name = row.name;
      if (result.codeRight && result.titleRight) {
        await worker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
        const data = await read(crop(page, at(result.codeRight) + 8, at(row.top), at(result.titleRight), at(row.bottom), 3));
        name = Scheme.title(data.text) || name;
      } else if (result.codeRight) {
        await worker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
        const data = await read(crop(page, at(result.codeRight) + 8, at(row.top), at(result.cols.credits) - width * 0.02, at(row.bottom), 3));
        name = Marksheet.title(data.text, row.code) || name;
      }
      return { ...(kind === "scheme" ? Scheme.reconcile(row, cells) : Marksheet.reconcile(row, cells, gradeFor)), name };
    };
    /* Each reader takes the next unread row; the results keep the page's order. */
    const subjects = [];
    let next = 0, done = 0;
    await Promise.all(workers.map(async (worker) => {
      while (next < result.subjects.length) {
        const i = next++;
        subjects[i] = await readRow(worker, result.subjects[i]);
        progress(`Checking subjects: ${++done} of ${result.subjects.length}…`);
      }
    }));
    return { ...result, subjects: subjects.filter((s) => kind !== "scheme" || s.intMax !== null) };
  }

  /* Turns a source by quarter turns, for photos taken sideways or upside down. */
  function turned(source, quarters) {
    const swap = quarters % 2 === 1;
    const canvas = Object.assign(document.createElement("canvas"), {
      width: swap ? source.height : source.width,
      height: swap ? source.width : source.height,
    });
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((quarters * Math.PI) / 2);
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    return canvas;
  }

  /* Cleaning a page takes long enough to freeze the screen, so it runs in a background
     thread. Where that is not possible it runs here, as before. */
  function cleanPage(gray, width, height, options) {
    const here = () => Preprocess.process(gray, width, height, options);
    return new Promise((resolve) => {
      let thread;
      const finish = (result) => {
        if (thread) thread.terminate();
        resolve(result);
      };
      try {
        thread = new Worker("Javascript/preprocess.js");
        thread.onmessage = (e) => finish(e.data);
        thread.onerror = () => finish(here());
        thread.postMessage({ gray, width, height, options });
      } catch (e) {
        finish(here());
      }
    });
  }

  /* One whole-page reading with the given settings. */
  async function readPage(worker, source, angle, pass, parser) {
    const page = grayOf(source, pass.width, angle);
    const { gray, cleaned } = await cleanPage(page.gray, page.width, page.height, pass);
    await worker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
    const { data } = await worker.recognize(canvasOf(cleaned, page.width, page.height));
    const words = data.words.map((w) => ({ t: w.text, c: w.confidence, ...w.bbox }));
    return { reading: parser.parse({ words, width: page.width }), gray, width: page.width, height: page.height };
  }

  async function ocr(source, progress, kind) {
    const parser = kind === "scheme" ? Scheme : Marksheet;
    progress("Downloading the text reader (first time only takes longer)…");
    await load("tesseract");
    const start = () =>
      Tesseract.createWorker("eng", 1, {
        workerPath: CDN + "tesseract.js@5.1.1/dist/worker.min.js",
        corePath: CDN + "tesseract.js-core@5.1.1",
        langPath: CDN + "@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
      });
    const worker = await start();
    /* With a spare core and enough memory, a second reader halves the waiting.
       Without it, everything still works, one step after another. */
    const roomy = navigator.hardwareConcurrency > 1 && !(navigator.deviceMemory < 4);
    const second = roomy ? start().catch(() => null) : Promise.resolve(null);
    try {
      const helper = await second;
      const workers = helper ? [worker, helper] : [worker];
      /* Try the page as it is; if little is found, try sharpening it, then turning it. */
      let best = null;
      for (const quarters of [0, 1, 3, 2]) {
        const image = quarters ? turned(source, quarters) : source;
        progress(quarters ? "Trying the page turned round…" : "Straightening the page…");
        await pause();
        const small = grayOf(image, 900, 0);
        const angle = Preprocess.skewAngle(small.gray, small.width, small.height);
        for (const passes of quarters ? [SHARP.slice(0, 1)] : [PASSES, SHARP]) {
          let result = null, page = null;
          progress("Reading the page…");
          await pause();
          const reads = [];
          for (let i = 0; i < passes.length; i += workers.length)
            reads.push(...(await Promise.all(passes.slice(i, i + workers.length).map((pass, j) => readPage(workers[j], image, angle, pass, parser)))));
          for (const read of reads) {
            if (!page || read.reading.subjects.length > page.reading.subjects.length) page = read;
            result = result ? parser.merge(result, read.reading) : read.reading;
          }
          if (!best || result.subjects.length > best.result.subjects.length) best = { result, page };
          if (best.result.subjects.length >= 4) break;
        }
        if (best.result.subjects.length >= 4) break;
      }
      let { result, page } = best;
      if (result.cols && result.subjects.length) {
        const canvas = canvasOf(page.gray, page.width, page.height);
        result = await readCells(workers, result, canvas, page.width, progress, kind);
      }
      return result;
    } finally {
      await worker.terminate();
      const helper = await second;
      if (helper) await helper.terminate();
    }
  }

  async function pdfPage(page, progress, kind) {
    const parser = kind === "scheme" ? Scheme : Marksheet;
    const view = page.getViewport({ scale: 1 });
    const scale = 2200 / view.width;
    const viewport = page.getViewport({ scale });
    if (viewport.height > 8000) throw new Error("This PDF page has an unusual shape and cannot be read.");
    const words = [];
    for (const item of (await page.getTextContent()).items) {
      const text = item.str;
      if (!text.trim()) continue;
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const h = (item.height || Math.abs(item.transform[3])) * scale;
      const per = (item.width * scale) / text.length;
      /* One text item can hold several words. */
      for (const m of text.matchAll(/\S+/g))
        words.push({ t: m[0], x0: x + m.index * per, x1: x + (m.index + m[0].length) * per, y0: y - h, y1: y });
    }
    const direct = words.length > 40 ? parser.parse({ words, width: viewport.width }) : null;
    if (direct && direct.subjects.length) return direct;
    const canvas = Object.assign(document.createElement("canvas"), {
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
    });
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    return ocr(canvas, progress, kind);
  }

  /* A PDF with real text is read directly; a scanned one goes through OCR. */
  async function pdf(file, progress, kind) {
    progress("Opening the PDF…");
    await load("pdf");
    pdfjsLib.GlobalWorkerOptions.workerSrc = CDN + "pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    let doc;
    try {
      doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
    } catch (e) {
      throw new Error("Could not open this PDF. It may be damaged or password-protected.");
    }
    try {
      let best = null;
      for (let n = 1; n <= Math.min(doc.numPages, 3); n++) {
        const result = await pdfPage(await doc.getPage(n), progress, kind);
        if (!best || result.subjects.length > best.subjects.length) best = result;
        if (best.subjects.length >= 4) break;
      }
      return best;
    } finally {
      await doc.destroy();
    }
  }

  async function read(file, progress, kind) {
    if (!file) throw new Error("Choose a file first.");
    if (file.size > MAX_BYTES) throw new Error("The file is larger than 15 MB.");
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdf(file, progress, kind);
    let image;
    try {
      image = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (e) {
      throw new Error("Could not open this file. Use a JPG, PNG or PDF.");
    }
    try {
      if (image.width * image.height > MAX_PIXELS) throw new Error("This picture is too large. Use one under 80 megapixels.");
      return await ocr(image, progress, kind);
    } finally {
      image.close();
    }
  }

  window.Extract = { read };
})();
