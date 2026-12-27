// A small web server for this folder, on this computer only.
//   node tools/serve.mjs [port]
import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {extname, join, normalize, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url)), port = +(process.argv[2] ?? 8080)
const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary'}
createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (path === '/') { res.writeHead(302, {location: '/examples/'}); return res.end() }
    if (path.endsWith('/')) path += 'index.html'
    const file = normalize(join(root, path))
    if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || /[\\/]\./.test(path)) throw Error('Outside')
    const info = await stat(file)
    if (!info.isFile()) throw Error('Not a file')
    res.writeHead(200, {'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-cache'})
    createReadStream(file).pipe(res)
  } catch { res.writeHead(404); res.end('Not found') }
}).listen(port, '127.0.0.1', () => console.log(`Ready hand   http://localhost:${port}/examples/
Form studio  http://localhost:${port}/examples/parametric.html
Hand Studio  http://localhost:${port}/public/
Live hand    http://localhost:${port}/public/live.html
Skin study   http://localhost:${port}/examples/study.html
Stop with Ctrl+C`))
