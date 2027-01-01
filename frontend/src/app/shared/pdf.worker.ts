// The background thread of pdf.js. This file exists so that the build makes a .js file of it:
// Angular bundles `new Worker(new URL('./pdf.worker', import.meta.url))` like any other script.
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';
