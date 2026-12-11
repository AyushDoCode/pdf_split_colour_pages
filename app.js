(() => {
  "use strict";

  const fileInput = document.getElementById("file-input");
  const dropZone = document.getElementById("drop-zone");
  const browseButton = document.getElementById("browse-button");
  const selectedFileRow = document.getElementById("selected-file");
  const fileName = document.getElementById("file-name");
  const fileSize = document.getElementById("file-size");
  const removeFileButton = document.getElementById("remove-file");
  const sensitivitySelect = document.getElementById("sensitivity");
  const splitButton = document.getElementById("split-button");
  const errorMessage = document.getElementById("error-message");
  const statusPill = document.getElementById("status-pill");
  const resultsSubtitle = document.getElementById("results-subtitle");
  const emptyState = document.getElementById("empty-state");
  const progressArea = document.getElementById("progress-area");
  const progressLabel = document.getElementById("progress-label");
  const progressValue = document.getElementById("progress-value");
  const progressFill = document.getElementById("progress-fill");
  const progressTrack = document.querySelector(".progress-track");
  const progressDetail = document.getElementById("progress-detail");
  const resultsContent = document.getElementById("results-content");
  const summaryText = document.getElementById("summary-text");
  const colorCount = document.getElementById("color-count");
  const colorPages = document.getElementById("color-pages");
  const colorEmpty = document.getElementById("color-empty");
  const monoCount = document.getElementById("mono-count");
  const monoPages = document.getElementById("mono-pages");
  const monoEmpty = document.getElementById("mono-empty");
  const colorDownload = document.getElementById("download-color");
  const monoDownload = document.getElementById("download-mono");

  let chosenFile = null;
  let outputBlobs = { color: null, mono: null };
  let busy = false;

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  }

  const formatBytes = (bytes) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  function setStatus(label, type = "") {
    statusPill.textContent = label;
    statusPill.className = `status-pill${type ? ` is-${type}` : ""}`;
  }

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
    setStatus("Couldn’t split", "error");
  }

  function clearError() {
    errorMessage.hidden = true;
    errorMessage.textContent = "";
  }

  function clearResults() {
    outputBlobs = { color: null, mono: null };
    resultsContent.hidden = true;
    progressArea.hidden = true;
    emptyState.hidden = false;
    resultsSubtitle.textContent = "Two tidy stacks, ready when you are.";
    setStatus("Waiting");
    colorDownload.disabled = true;
    monoDownload.disabled = true;
  }

  function selectFile(file) {
    clearError();
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      chosenFile = null;
      selectedFileRow.hidden = true;
      dropZone.classList.remove("has-file");
      splitButton.disabled = true;
      clearResults();
      showError("Choose a PDF file to get started.");
      return;
    }

    chosenFile = file;
    fileName.textContent = file.name;
    fileSize.textContent = formatBytes(file.size);
    selectedFileRow.hidden = false;
    dropZone.classList.add("has-file");
    splitButton.disabled = false;
    clearResults();
    fileInput.value = "";
  }

  function clearFile() {
    chosenFile = null;
    fileInput.value = "";
    selectedFileRow.hidden = true;
    dropZone.classList.remove("has-file");
    splitButton.disabled = true;
    clearError();
    clearResults();
  }

  function setBusy(value) {
    busy = value;
    splitButton.disabled = value || !chosenFile;
    removeFileButton.disabled = value;
    sensitivitySelect.disabled = value;
    browseButton.disabled = value;
  }

  function updateProgress(percent, label, detail) {
    const safePercent = Math.max(0, Math.min(100, percent));
    progressLabel.textContent = label;
    progressValue.textContent = `${Math.round(safePercent)}%`;
    progressFill.style.width = `${safePercent}%`;
    progressTrack.setAttribute("aria-valuenow", String(Math.round(safePercent)));
    progressDetail.textContent = detail;
  }

  function abbreviatePages(pageNumbers) {
    if (pageNumbers.length === 0) return "";
    const ranges = [];
    let start = pageNumbers[0];
    let end = start;

    for (let index = 1; index < pageNumbers.length; index += 1) {
      const current = pageNumbers[index];
      if (current === end + 1) {
        end = current;
      } else {
        ranges.push(start === end ? `${start}` : `${start}–${end}`);
        start = current;
        end = current;
      }
    }
    ranges.push(start === end ? `${start}` : `${start}–${end}`);
    return `Pages ${ranges.join(", ")}`;
  }

  function classifyPixels(imageData, sensitivity) {
    const settings = sensitivity === "sensitive"
      ? { difference: 12, minimumRatio: 0.0001, minimumSamples: 8 }
      : { difference: 21, minimumRatio: 0.00025, minimumSamples: 12 };
    const data = imageData.data;
    let sampled = 0;
    let chromatic = 0;

    // Sample one in every four pixels to keep large PDFs responsive.
    for (let offset = 0; offset < data.length; offset += 16) {
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
      sampled += 1;
      if (spread >= settings.difference && Math.max(red, green, blue) > 48) chromatic += 1;
    }

    return chromatic >= settings.minimumSamples && chromatic / Math.max(sampled, 1) >= settings.minimumRatio;
  }

  function explainError(error) {
    const message = String(error && error.message ? error.message : error).toLowerCase();
    if (message.includes("password") || message.includes("encrypted")) {
      return "This PDF is password-protected. Remove its password, then try again.";
    }
    if (message.includes("pdfjslib") || message.includes("pdf-lib") || message.includes("pdfdocument")) {
      return "The PDF tools couldn’t load. Check your internet connection and reload this page.";
    }
    if (message.includes("invalid pdf") || message.includes("formaterror") || message.includes("missing pdf")) {
      return "This file couldn’t be read as a PDF. Try exporting it again and re-uploading it.";
    }
    return "Couldn’t split this PDF. It may be damaged or too large for this browser to process.";
  }

  async function renderAndClassify(pdf, canvas, context, sensitivity, pageIndex) {
    const page = await pdf.getPage(pageIndex + 1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, 900 / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale: Math.max(scale, 0.25) });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const isColor = classifyPixels(pixels, sensitivity);
    page.cleanup();
    return isColor;
  }

  async function makePdf(sourcePdf, pageIndexes) {
    if (!pageIndexes.length) return null;
    const newPdf = await PDFLib.PDFDocument.create();
    const pages = await newPdf.copyPages(sourcePdf, pageIndexes);
    pages.forEach((page) => newPdf.addPage(page));
    return new Blob([await newPdf.save()], { type: "application/pdf" });
  }

  function setResultRow(kind, pageNumbers, blob, baseName) {
    const isColor = kind === "color";
    const countElement = isColor ? colorCount : monoCount;
    const pageElement = isColor ? colorPages : monoPages;
    const emptyElement = isColor ? colorEmpty : monoEmpty;
    const downloadButton = isColor ? colorDownload : monoDownload;
    const label = isColor ? "color" : "black-and-white";

    countElement.textContent = `${pageNumbers.length} ${pageNumbers.length === 1 ? "page" : "pages"}`;
    pageElement.textContent = abbreviatePages(pageNumbers);
    pageElement.hidden = pageNumbers.length === 0;
    emptyElement.hidden = pageNumbers.length !== 0;
    outputBlobs[kind === "color" ? "color" : "mono"] = blob;
    downloadButton.disabled = !blob;
    downloadButton.setAttribute("aria-label", blob ? `Download ${label} pages PDF` : `No ${label} pages to download`);
    downloadButton.dataset.filename = `${baseName}-${isColor ? "color" : "black-and-white"}-pages.pdf`;
  }

  async function splitPdf() {
    if (!chosenFile || busy) return;
    clearError();
    clearResults();
    setBusy(true);
    emptyState.hidden = true;
    progressArea.hidden = false;
    setStatus("Working", "working");
    resultsSubtitle.textContent = "Checking each page before we sort it.";
    updateProgress(2, "Opening your PDF…", "The file stays in this browser.");

    try {
      if (!window.pdfjsLib || !window.PDFLib) throw new Error("PDF tools not available");
      const bytes = await chosenFile.arrayBuffer();
      // PDF.js transfers its input buffer to the worker, so keep a separate copy for PDF-Lib.
      const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) });
      const pdf = await loadingTask.promise;
      if (pdf.numPages < 1) throw new Error("Invalid PDF: no pages");

      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d", { willReadFrequently: true });
      const colorIndexes = [];
      const monoIndexes = [];
      const colorPageNumbers = [];
      const monoPageNumbers = [];
      const sensitivity = sensitivitySelect.value;

      for (let pageIndex = 0; pageIndex < pdf.numPages; pageIndex += 1) {
        const isColor = await renderAndClassify(pdf, canvas, context, sensitivity, pageIndex);
        if (isColor) {
          colorIndexes.push(pageIndex);
          colorPageNumbers.push(pageIndex + 1);
        } else {
          monoIndexes.push(pageIndex);
          monoPageNumbers.push(pageIndex + 1);
        }
        const percent = 8 + ((pageIndex + 1) / pdf.numPages) * 72;
        updateProgress(percent, "Checking page color…", `Page ${pageIndex + 1} of ${pdf.numPages}`);
      }

      pdf.cleanup();
      const sourcePdf = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
      updateProgress(84, "Building your print files…", "Keeping the original pages in their original order.");
      const colorBlob = await makePdf(sourcePdf, colorIndexes);
      updateProgress(92, "Building your print files…", "Almost ready to download.");
      const monoBlob = await makePdf(sourcePdf, monoIndexes);

      const baseName = chosenFile.name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-") || "document";
      setResultRow("color", colorPageNumbers, colorBlob, baseName);
      setResultRow("mono", monoPageNumbers, monoBlob, baseName);
      summaryText.textContent = `${pdf.numPages} ${pdf.numPages === 1 ? "page" : "pages"} sorted into two groups.`;
      progressArea.hidden = true;
      resultsContent.hidden = false;
      resultsSubtitle.textContent = "Download either stack when you’re ready to print.";
      setStatus("Ready", "ready");
    } catch (error) {
      progressArea.hidden = true;
      resultsSubtitle.textContent = "We couldn’t finish this file.";
      showError(explainError(error));
    } finally {
      setBusy(false);
    }
  }

  function download(kind) {
    const blob = outputBlobs[kind];
    const button = kind === "color" ? colorDownload : monoDownload;
    if (!blob || button.disabled) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = button.dataset.filename || `${kind}-pages.pdf`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  fileInput.addEventListener("change", () => selectFile(fileInput.files && fileInput.files[0]));
  browseButton.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!busy) fileInput.click();
  });
  dropZone.addEventListener("click", (event) => {
    if (event.target.closest("button")) return;
    if (!busy) fileInput.click();
  });
  ["dragenter", "dragover"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      if (!busy) dropZone.classList.add("is-dragging");
    });
  });
  ["dragleave", "drop"].forEach((eventName) => {
    dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropZone.classList.remove("is-dragging");
    });
  });
  dropZone.addEventListener("drop", (event) => {
    if (busy) return;
    const file = event.dataTransfer && event.dataTransfer.files[0];
    if (file) selectFile(file);
  });
  removeFileButton.addEventListener("click", clearFile);
  splitButton.addEventListener("click", splitPdf);
  colorDownload.addEventListener("click", () => download("color"));
  monoDownload.addEventListener("click", () => download("mono"));
})();
