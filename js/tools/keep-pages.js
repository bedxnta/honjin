import { PDFEngine } from '../pdf-engine.js';
import { UI } from '../ui.js';

export function renderKeepPagesTool(container) {
  let pdfBytes = null;
  let pdfJsDoc = null;
  let totalPages = 0;
  let originalFilename = '';
  let pagesState = [];

  container.innerHTML = `
    <div id="keep-drop-area"></div>
    <div id="keep-workspace" style="display:none;">
      <div class="page-organizer-toolbar">
        <div class="organizer-info">
          <strong id="keep-count-badge">0 pages selected</strong>
          <span>• Click thumbnails you want to keep</span>
        </div>
        <div class="organizer-quick-actions">
          <button id="btn-keep-all" class="btn-subtle" style="margin:0; padding: 0.35rem 0.8rem; font-size:0.8rem;">Select All</button>
          <button id="btn-keep-none" class="btn-subtle" style="margin:0; padding: 0.35rem 0.8rem; font-size:0.8rem;">Clear</button>
          <button id="btn-keep-invert" class="btn-subtle" style="margin:0; padding: 0.35rem 0.8rem; font-size:0.8rem;">Invert</button>
        </div>
      </div>
      <div id="keep-visual-grid" class="visual-page-grid"></div>
      <div class="action-bar" style="margin-top: 1.25rem;">
        <button id="btn-keep-change-file" class="btn-secondary">Choose another PDF</button>
        <button id="btn-keep-exec" class="btn-primary">Select pages to keep</button>
      </div>
    </div>
  `;

  const dropArea = container.querySelector('#keep-drop-area');
  const workspace = container.querySelector('#keep-workspace');
  const grid = container.querySelector('#keep-visual-grid');
  const countBadge = container.querySelector('#keep-count-badge');
  const keepBtn = container.querySelector('#btn-keep-exec');

  const dropzone = UI.createDropzone({
    accept: '.pdf',
    multiple: false,
    title: 'Drop PDF to keep selected pages',
    desc: 'Choose the pages to keep in your new document',
    onFiles: async (files) => {
      const file = files[0];
      if (!file || !file.name.toLowerCase().endsWith('.pdf')) {
        UI.toast('Please select a valid PDF file.', 'error');
        return;
      }

      originalFilename = file.name;
      try {
        pdfBytes = await PDFEngine.readFileAsArrayBuffer(file);
        pdfJsDoc = await PDFEngine.loadPDFJSDoc(pdfBytes);
        totalPages = pdfJsDoc.numPages;
        await initPages();
        dropArea.style.display = 'none';
        workspace.style.display = 'block';
      } catch (err) {
        console.error(err);
        UI.toast('Failed to load PDF: ' + err.message, 'error');
      }
    }
  });
  dropArea.appendChild(dropzone);

  container.querySelector('#btn-keep-change-file').addEventListener('click', () => {
    pdfBytes = null;
    pdfJsDoc = null;
    pagesState = [];
    dropArea.style.display = 'block';
    workspace.style.display = 'none';
  });

  async function initPages() {
    pagesState = [];
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 2rem; color: var(--ink-muted);">
        <span class="spinner" style="display:inline-block; border-color: var(--border-strong); border-top-color: var(--hanko-red);"></span>
        <p style="margin-top:0.75rem;">Rendering page thumbnails...</p>
      </div>
    `;

    for (let i = 1; i <= totalPages; i++) {
      const canvas = document.createElement('canvas');
      await PDFEngine.renderPageToCanvas(pdfJsDoc, i, canvas, 0.35);
      pagesState.push({ pageNum: i, toKeep: false, canvas });
    }
    renderGrid();
  }

  function renderGrid() {
    grid.innerHTML = '';
    const selectedCount = pagesState.filter(page => page.toKeep).length;
    countBadge.textContent = `${selectedCount} selected to keep (${totalPages - selectedCount} will be discarded)`;

    pagesState.forEach(page => {
      const card = document.createElement('div');
      card.className = `page-thumb-card selectable ${page.toKeep ? 'selected-keep' : ''}`;
      card.title = `Click to ${page.toKeep ? 'remove from kept pages' : 'keep'} page ${page.pageNum}`;

      const canvasWrapper = document.createElement('div');
      canvasWrapper.className = 'page-canvas-wrapper';
      const displayCanvas = document.createElement('canvas');
      displayCanvas.width = page.canvas.width;
      displayCanvas.height = page.canvas.height;
      displayCanvas.getContext('2d').drawImage(page.canvas, 0, 0);
      canvasWrapper.appendChild(displayCanvas);
      card.appendChild(canvasWrapper);

      const footer = document.createElement('div');
      footer.className = 'page-thumb-footer';
      footer.innerHTML = `
        <span class="page-number-tag">Page ${page.pageNum}</span>
        <span style="font-size:0.7rem; color:${page.toKeep ? '#059669' : 'var(--ink-muted)'}; font-weight:600;">
          ${page.toKeep ? 'Keep' : 'Discard'}
        </span>
      `;
      card.appendChild(footer);

      card.addEventListener('click', () => {
        page.toKeep = !page.toKeep;
        renderGrid();
      });
      grid.appendChild(card);
    });

    keepBtn.disabled = selectedCount === 0;
    keepBtn.textContent = selectedCount === 0
      ? 'Select pages to keep'
      : `Keep ${selectedCount} Page${selectedCount === 1 ? '' : 's'} & Save`;
  }

  container.querySelector('#btn-keep-all').addEventListener('click', () => {
    pagesState.forEach(page => { page.toKeep = true; });
    renderGrid();
  });
  container.querySelector('#btn-keep-none').addEventListener('click', () => {
    pagesState.forEach(page => { page.toKeep = false; });
    renderGrid();
  });
  container.querySelector('#btn-keep-invert').addEventListener('click', () => {
    pagesState.forEach(page => { page.toKeep = !page.toKeep; });
    renderGrid();
  });

  keepBtn.addEventListener('click', async () => {
    const pagesToKeep = pagesState.filter(page => page.toKeep).map(page => page.pageNum);
    if (pagesToKeep.length === 0) return;

    try {
      UI.setButtonLoading(keepBtn, true, 'Keeping pages...');
      const sourceDoc = await PDFEngine.loadPDFLibDoc(pdfBytes);
      const newDoc = await window.PDFLib.PDFDocument.create();
      const copied = await newDoc.copyPages(sourceDoc, pagesToKeep.map(pageNum => pageNum - 1));
      copied.forEach(page => newDoc.addPage(page));

      const newBytes = await newDoc.save();
      const baseName = originalFilename.replace(/\.[^/.]+$/, '');
      PDFEngine.downloadBlob(newBytes, `${baseName}-kept.pdf`);
      UI.toast(`Kept ${pagesToKeep.length} pages successfully!`, 'success');
      UI.closeDialog();
    } catch (err) {
      console.error(err);
      UI.toast('Failed to keep pages: ' + err.message, 'error');
    } finally {
      UI.setButtonLoading(keepBtn, false);
    }
  });
}
