// 前端強制壓縮工具：相片與 PDF 上載 Cloudflare R2 前必經此模組

export async function compressImageFile(file, options = {}) {
  const maxWidth = options.maxWidth ?? 1600;
  const maxHeight = options.maxHeight ?? 1600;
  const quality = options.quality ?? 0.82;
  const targetMaxBytes = options.targetMaxBytes ?? 1500 * 1024; // ~1.5MB

  const bitmap = await createImageBitmap(file);
  let { width, height } = bitmap;

  const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
  width = Math.max(1, Math.round(width * ratio));
  height = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  let currentQuality = quality;
  let blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', currentQuality)
  );

  while (blob && blob.size > targetMaxBytes && currentQuality > 0.70) {
    currentQuality = Number((currentQuality - 0.1).toFixed(2));
    blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', currentQuality)
    );
  }

  const baseName = (file.name || 'invoice').replace(/\.[^.]+$/, '');
  return new File([blob], `${baseName}-compressed.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}

export async function prepareInvoiceUpload(file) {
  if (!file) {
    throw new Error('未選擇任何發票檔案');
  }

  const mime = (file.type || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(file.name || '');

  if (isPdf) {
    // 瀏覽器端輕量檢查：拒絕過大未壓縮 PDF，提示先壓縮或拍照
    const maxPdfBytes = 4 * 1024 * 1024; // 4MB 上限
    if (file.size > maxPdfBytes) {
      throw new Error('PDF 超過 4MB 上限，請先壓縮 PDF 或改用手機影相壓縮上傳');
    }
    return {
      file,
      kind: 'pdf',
      originalSize: file.size,
      compressedSize: file.size,
      contentType: 'application/pdf',
    };
  }

  const compressed = await compressImageFile(file);
  return {
    file: compressed,
    kind: 'image',
    originalSize: file.size,
    compressedSize: compressed.size,
    contentType: compressed.type,
  };
}