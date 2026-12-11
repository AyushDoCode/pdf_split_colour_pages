# PageSplit

PageSplit separates a PDF into a color-pages PDF and a black-and-white-pages PDF. It renders each page in the browser to detect color, then copies the matching original pages into two new PDFs. Page content and order are preserved.

## Run locally

1. Install Node.js if it is not already installed.
2. From this folder, run `npm start`.
3. Open <http://127.0.0.1:4173> in your browser.

The PDF.js and PDF-Lib browser libraries are loaded from CDNJS, so an internet connection is needed when opening the app. The PDF itself is read and processed locally; its contents are not uploaded.

## Detection

Standard detection ignores very slight color variation. Choose **Sensitive** if a page has faint colors or small colored details. A page is kept intact and sent to one output based on its rendered color content; this tool does not convert pages to grayscale.
