FROM node:20-alpine

# OCR (scanned PDFs and images): Tesseract + Poppler's pdftoppm
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng poppler-utils

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 5000

CMD ["node", "server.js"]
