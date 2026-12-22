// Los videos del celular guardan donde se grabaron (GPS), igual que las fotos. Las fotos se limpian al re-codificarlas
// en el servidor; el video se sube directo, asi que se limpia aca, en el navegador, antes de subirlo.
// Un MP4/MOV es una lista de cajas [tamaño][tipo][contenido]. A las de metadatos se les cambia el tipo por `free`
// (espacio libre) y se vacian: el archivo mide lo mismo, y los datos de imagen y sonido no se mueven de lugar.

type Box = { type: string; start: number; body: number; end: number }

const typeAt = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))

// Encabezado de la caja que empieza en `at`. null = no hay una caja valida.
const boxAt = (view: DataView, at: number, limit: number): Box | null => {
  if (at + 8 > limit) return null
  let size = view.getUint32(at)
  let header = 8
  if (size === 1) {
    if (at + 16 > limit) return null
    size = Number(view.getBigUint64(at + 8))
    header = 16
  } else if (size === 0) size = limit - at
  if (size < header || at + size > limit) return null
  return { type: typeAt(view, at + 4), start: at, body: at + header, end: at + size }
}

const children = (view: DataView, from: number, to: number): Box[] => {
  const boxes: Box[] = []
  for (let at = from; ; ) {
    const box = boxAt(view, at, to)
    if (!box) return boxes
    boxes.push(box)
    at = box.end
  }
}

const PRIVATE = ['udta', 'meta', 'uuid']

const blank = (bytes: Uint8Array, box: Box) => {
  bytes.set([0x66, 0x72, 0x65, 0x65], box.start + 4) // "free"
  bytes.fill(0, box.body, box.end)
}

// Pista de datos con hora (la de iPhone puede llevar la ubicacion), no de imagen ni sonido
const isMetaTrack = (view: DataView, trak: Box) => {
  const mdia = children(view, trak.body, trak.end).find((b) => b.type === 'mdia')
  const hdlr = mdia && children(view, mdia.body, mdia.end).find((b) => b.type === 'hdlr')
  return Boolean(hdlr && hdlr.body + 12 <= hdlr.end && typeAt(view, hdlr.body + 8) === 'meta')
}

// Limpia una caja `moov` completa, en el lugar
export const scrubMoov = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const moov = boxAt(view, 0, bytes.length)
  if (moov?.type !== 'moov') return
  for (const box of children(view, moov.body, moov.end)) {
    if (PRIVATE.includes(box.type)) blank(bytes, box)
    else if (box.type === 'trak') {
      if (isMetaTrack(view, box)) blank(bytes, box)
      else for (const inner of children(view, box.body, box.end)) if (PRIVATE.includes(inner.type)) blank(bytes, inner)
    }
  }
}

const MAX_BOX = 64 * 1024 * 1024 // lo que se carga en memoria; un moov real pesa unos pocos MB

// Devuelve el video sin metadatos. Si no es un MP4/MOV (p. ej. WebM) lo devuelve igual.
export const stripVideoMetadata = async (file: Blob): Promise<Blob> => {
  const parts: BlobPart[] = []
  let changed = false
  for (let at = 0; at < file.size; ) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer())
    if (head.byteLength < 8) return file
    let size = head.getUint32(0)
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8))
    else if (size === 0) size = file.size - at
    if (size < 8 || at + size > file.size) return file
    const type = typeAt(head, 4)
    if (at === 0 && !/^(ftyp|wide|moov|mdat|free|skip)$/.test(type)) return file

    const slice = file.slice(at, at + size)
    if ((type === 'moov' || PRIVATE.includes(type)) && size <= MAX_BOX) {
      const bytes = new Uint8Array(await slice.arrayBuffer())
      if (type === 'moov') scrubMoov(bytes)
      else blank(bytes, { type, start: 0, body: 8, end: bytes.length })
      parts.push(bytes)
      changed = true
    } else parts.push(slice)
    at += size
  }
  return changed ? new Blob(parts, { type: file.type }) : file
}
