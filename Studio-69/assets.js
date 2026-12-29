// Classic scripts keep the library usable directly from an extracted file:// folder.
const meshCache = new Map()
const meshRequests = new Map()
const textureRequests = new Map()
const textures = new Map()

function decode(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const binary = atob(s)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function inflate(str) {
  const stream = new Blob([decode(str)]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

function unpack(id) {
  return inflate(document.getElementById(id).textContent.trim())
}

function registerMesh(id, packed) {
  if (!/^\d{2}$/.test(id)) throw Error('Invalid model ID')
  meshCache.set(id, packed)
  if (meshCache.size > 3) meshCache.delete(meshCache.keys().next().value)
}

function registerTexture(key, jpeg) {
  if (!/^[a-z]+$/.test(key)) throw Error('Invalid texture key')
  textures.set(key, decode(jpeg))
}

function loadAsset(file, key, cache, requests) {
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  if (requests.has(key)) return requests.get(key)
  const script = document.createElement('script')
  const request = new Promise((resolve, reject) => {
    script.src = './data/' + file + '.js'
    script.onload = () => cache.has(key) ? resolve(cache.get(key)) : reject(Error(script.src))
    script.onerror = () => reject(Error(script.src))
    document.head.append(script)
  }).finally(() => {
    requests.delete(key)
    script.remove()
  })
  requests.set(key, request)
  return request
}

function source(id) {
  if (!/^\d{2}$/.test(id)) throw Error('Invalid model ID')
  return loadAsset(id, id, meshCache, meshRequests)
}

function readMap(key) {
  if (!/^[a-z]+$/.test(key)) throw Error('Invalid texture key')
  return loadAsset('map-' + key, key, textures, textureRequests)
}

async function parts(item) {
  const [header, ...maps] = await Promise.all([
    source(item.id).then(inflate).catch(error => {
      meshCache.delete(item.id)
      throw error
    }),
    ...item.maps.map(readMap)
  ])
  const chunks = [new Uint8Array(header)]
  let length = header.byteLength
  for (const map of maps) {
    chunks.push(map)
    length += map.length
    const padding = (-map.length) & 3
    if (padding) chunks.push(new Uint8Array(padding))
    length += padding
  }
  if (length !== item.bytes || new DataView(header).getUint32(8, true) !== length) {
    throw Error('Incomplete GLB ' + item.id)
  }
  return chunks
}

// Only GLTFLoader needs a contiguous buffer. Export directly from the chunks.
async function getGLB(item) {
  const chunks = await parts(item)
  const buffer = new Uint8Array(item.bytes)
  let offset = 0
  for (const chunk of chunks) {
    buffer.set(chunk, offset)
    offset += chunk.length
  }
  return buffer.buffer
}

async function exportGLB(item) {
  return new Blob(await parts(item), {type: 'model/gltf-binary'})
}
