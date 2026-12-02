const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^127\./,
  /^10\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

/**
 * Validates that an external feed URL is HTTPS and does not target private/loopback networks (SSRF guard).
 */
export function validateSafeExternalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL nguồn không đúng định dạng.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Chỉ cho phép nguồn chính thống sử dụng giao thức HTTPS.');
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host || PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
    throw new Error('URL không được phép trỏ tới địa chỉ mạng nội bộ hoặc localhost.');
  }

  return parsed;
}
