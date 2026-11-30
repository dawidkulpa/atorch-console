// Zero-dependency static server for a build directory, used by Playwright's webServer and e2e/perf.cjs.
// Usage: node e2e/serve.cjs [port] [dir]   (defaults 8304 and dist-test/, the test build; bound to 127.0.0.1)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.map': 'application/json',
};

/** The production response headers (`add_header name "value"` lines of nginx/security-headers.conf). */
const SECURITY_HEADERS = Object.fromEntries(
  [...fs.readFileSync(path.resolve(__dirname, '../nginx/security-headers.conf'), 'utf8').matchAll(/^add_header\s+(\S+)\s+"([^"]*)"/gm)].map((m) => [m[1], m[2]]),
);
if (!SECURITY_HEADERS['Content-Security-Policy']) throw new Error('nginx/security-headers.conf: no Content-Security-Policy');

/** Static file server for `root` with the production security headers; unknown paths get index.html. Exported for e2e/perf.cjs. */
const createServer = (root) =>
  http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = path.join(root, pathname);
    if (!file.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
    fs.readFile(file, (error, data) => {
      if (error) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });

module.exports = { createServer };

if (require.main === module) {
  const port = Number(process.argv[2] || 8304);
  const root = path.resolve(__dirname, '..', process.argv[3] || 'dist-test');
  createServer(root).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
}
