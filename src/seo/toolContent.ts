// Search titles, descriptions and help text for the most searched tools (server only). English is the key, Urdu is
// in src/i18n/urWeb.ts. Every sentence must stay true of the tool: change it when the tool changes.
export type Faq = [question: string, answer: string];
export type ToolContent = { title: string; description: string; steps: string[]; faq: Faq[] };

// only true of tools that run fully in the browser, like the ones below
const COMMON: Faq[] = [
  ['Is it free?', 'Yes. There is no sign-up and no watermark.'],
  ['Are my files uploaded?', 'No. The work happens in your browser, so your files stay on your device.'],
];

export const TOOL_CONTENT: Record<string, ToolContent> = {
  'merge-pdf': {
    title: 'Merge PDF files online free',
    description: 'Join several PDF files into one, in the order you choose. Free, no sign-up, and your files are not uploaded.',
    steps: ['Choose two or more PDF files.', 'Put them in order and merge.', 'Download the result.'],
    faq: [['Can I change the order of the files?', 'Yes. Arrange the files before you merge; the new PDF follows that order.'], ...COMMON],
  },
  'split-pdf': {
    title: 'Split PDF online free',
    description: 'Split a PDF by page ranges, into single pages or every few pages. Free, and the file is not uploaded.',
    steps: ['Choose your PDF.', 'Pick page ranges, every page or every few pages.', 'Download the result.'],
    faq: [['How do I take out only some pages?', 'Choose page ranges and type the pages you want, with commas between ranges, for example 1-2, 5-6.'], ...COMMON],
  },
  'compress-pdf': {
    title: 'Compress PDF online free',
    description: 'Make a PDF file smaller for email or upload. Text stays sharp. Free, and the file is not uploaded.',
    steps: ['Choose your PDF.', 'Pick quality reduction or lossless, then compress.', 'Download the result.'],
    faq: [['Will the quality drop?', 'Lossless keeps the same quality. Quality reduction makes the photos smaller, while text stays sharp. If the file cannot be made smaller, you keep the original.'], ...COMMON],
  },
  'pdf-to-word': {
    title: 'PDF to Word converter free',
    description: 'Turn a PDF into an editable Word file (DOCX), in English or Urdu. Free, and the file is not uploaded.',
    steps: ['Choose your PDF.', 'Pick editable text or keep layout, then convert.', 'Download the result.'],
    faq: [['Can it read a scanned PDF?', 'Yes. Turn on "Read scanned pages (OCR)". It is slower, and clear scans give the best text.'], ...COMMON],
  },
  'images-to-pdf': {
    title: 'JPG to PDF converter free',
    description: 'Turn JPG, PNG and other photos into one PDF, on A4, Letter or the photo size. Free, with no upload.',
    steps: ['Choose your photos.', 'Set the page size, direction and margin.', 'Download the result.'],
    faq: [['Can I put many photos in one PDF?', 'Yes. Choose them all at once; each photo becomes a page.'], ...COMMON],
  },
  'pdf-to-image': {
    title: 'PDF to JPG converter free',
    description: 'Save PDF pages as JPG or PNG pictures, all pages or only the ones you choose. Free, with no upload.',
    steps: ['Choose your PDF.', 'Pick JPG or PNG, the quality and the pages.', 'Download the result.'],
    faq: [['Which quality should I pick for printing?', 'Choose "High (for print)". Normal is enough for screens.'], ...COMMON],
  },
  'compress-image': {
    title: 'Compress image to KB online free',
    description: 'Make JPG, PNG or WEBP photos smaller, by quality or to a target size in KB. Free, with no upload.',
    steps: ['Choose one or more photos.', 'Pick a target size or set the quality.', 'Download the result.'],
    faq: [['Can I get a photo under a size limit for a form?', 'Yes. Pick one of the target sizes in KB instead of setting the quality yourself.'], ...COMMON],
  },
  'resize-image': {
    title: 'Resize image online free',
    description: 'Resize photos by pixels, percent or ready sizes for social media. Free, and photos are not uploaded.',
    steps: ['Choose one or more photos.', 'Enter pixels, a percent or pick a preset.', 'Download the result.'],
    faq: [['Will my photo be stretched?', 'Not when "Keep proportions" is on.'], ...COMMON],
  },
  'remove-bg': {
    title: 'Remove background from image free',
    description: 'Cut out a person or product and remove the background, for one photo or many. Free, with no upload.',
    steps: ['Choose one or more photos.', 'Wait while the background is removed.', 'Download one photo or all of them as a ZIP.'],
    faq: [['Why is the first photo slower?', 'The first time, your browser downloads the model that finds the subject. After that it is much faster.'], ...COMMON],
  },
  'passport-photo': {
    title: 'Passport size photo maker free',
    description: 'Make a passport or ID photo in country sizes, with a white background and a print sheet. Free, no upload.',
    steps: ['Choose a clear photo facing the camera.', 'Pick the size and check the face position.', 'Download the result.'],
    faq: [['Will the photo be accepted?', 'Rules differ between offices. Check the official rules for size, background and pose before you submit.'], ...COMMON],
  },
  'unlock-pdf': {
    title: 'Unlock PDF: remove a password free',
    description: 'Remove the password from a PDF you can already open. Free, and the file and password stay on your device.',
    steps: ['Choose the locked PDF.', 'Type its password and unlock.', 'Download the result.'],
    faq: [['Can it open a PDF if I forgot the password?', 'No. You need the password; this tool only saves a copy without it.'], ...COMMON],
  },
  'ocr': {
    title: 'Image to text (OCR) free',
    description: 'Copy the text out of a photo or screenshot, then fix it and save it. Free, and the photo is not uploaded.',
    steps: ['Choose a photo of the text.', 'Check the text that was read and fix any mistakes.', 'Copy the text or save it as a file.'],
    faq: [['How do I get the best result?', 'Take the photo straight on, in good light, with the text large and sharp.'], ...COMMON],
  },
  'urdu-ocr': {
    title: 'Urdu OCR: image to Urdu text free',
    description: 'Read printed Urdu from a photo and turn it into text you can copy and edit. Free, with no upload.',
    steps: ['Choose a photo of printed Urdu.', 'Check the text that was read and fix any mistakes.', 'Copy the text or save it as a file.'],
    faq: [['Does it read handwriting?', 'It is made for printed text. Handwriting often comes out with many mistakes.'], ...COMMON],
  },
};
