const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function readImage(url) {
  const parsedUrl = new URL(url);
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS media can be fetched.");
  }

  const response = await fetch(parsedUrl.href, { credentials: "include" });
  if (!response.ok) {
    throw new Error(`Image request failed with status ${response.status}.`);
  }

  const contentType = response.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
    throw new Error("The media is not a supported raster image.");
  }

  const declaredSize = Number(response.headers.get("content-length"));
  if (declaredSize > MAX_MEDIA_BYTES) {
    throw new Error("The image exceeds the 8 MB scan limit.");
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("The image response has no readable body.");
  }

  const chunks = [];
  let totalSize = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalSize += value.length;
    if (totalSize > MAX_MEDIA_BYTES) {
      await reader.cancel();
      throw new Error("The image exceeds the 8 MB scan limit.");
    }

    chunks.push(value);
  }

  const bytes = new Uint8Array(totalSize);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  return { data: toBase64(bytes), type: contentType };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "fetch-image-for-scan") return false;
  if (!sender.tab || !sender.url || !/^https?:/.test(sender.url)) return false;
  if (typeof message.url !== "string") return false;

  readImage(message.url)
    .then(sendResponse)
    .catch((error) => {
      console.warn(
        "Thirst Trap could not read an image for local scanning.",
        error,
      );
      sendResponse({ error: error.message });
    });

  return true;
});
