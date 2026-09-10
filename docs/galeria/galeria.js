"use strict";
// A página contém apenas a interface. Fotos e manifestos continuam no Storage privado.
// O identificador fica no fragmento, que não é enviado ao servidor da página.
const API = "https://nydrgffwvtgytjxalmpy.supabase.co/functions/v1/cabine-fotos";
const ID = /^[0-9a-z]+-[a-z2-9]{24}$/;
const status = document.getElementById("status");
const message = document.getElementById("mensagem");
const files = [];
const urls = [];
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function canShare(items) { try { return !!navigator.canShare?.({ files: items }); } catch { return false; } }
async function share(items) {
  try { await navigator.share({ files: items }); }
  catch (error) { if (error.name !== "AbortError") message.textContent = "Não foi possível compartilhar. Use Salvar foto para baixar."; }
}

// ZIP sem compressão: JPEG já é comprimido. Nomes são gerados pela aplicação.
function zip(items) {
  const parts = [], central = []; let offset = 0, directorySize = 0;
  for (const item of items) {
    const name = new TextEncoder().encode(item.name), bytes = item.bytes;
    let crc = 0xffffffff;
    for (const byte of bytes) { crc ^= byte; for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
    crc = (crc ^ 0xffffffff) >>> 0;
    const head = new Uint8Array(30), h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(12, 33, true);
    h.setUint32(14, crc, true); h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true); h.setUint16(26, name.length, true);
    parts.push(head, name, bytes);
    const entry = new Uint8Array(46), e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(14, 33, true);
    e.setUint32(16, crc, true); e.setUint32(20, bytes.length, true); e.setUint32(24, bytes.length, true); e.setUint16(28, name.length, true); e.setUint32(42, offset, true);
    central.push(entry, name); directorySize += entry.length + name.length; offset += head.length + name.length + bytes.length;
  }
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, items.length, true); e.setUint16(10, items.length, true);
  e.setUint32(12, directorySize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
async function load() {
  const id = location.hash.slice(1);
  if (!ID.test(id)) throw new Error("Abra o link ou escaneie o código QR exibido pela cabine.");
  const response = await fetch(`${API}/g/${id}`);
  if (response.status === 410) throw new Error("Este link expirou. Procure o pessoal da cabine para recuperar suas fotos.");
  if (!response.ok) throw new Error("Não foi possível abrir esta galeria. Confira a conexão e tente novamente.");
  const gallery = await response.json();
  if (!Array.isArray(gallery.fotos) || !gallery.fotos.length || gallery.fotos.length > 31 || !Number.isFinite(gallery.expira)) throw new Error("Galeria inválida.");
  // Ordena também manifestos antigos, sem deduzir o tipo pela posição.
  const ordered = [...gallery.fotos].sort((a, b) => Number(a.nome === "montagem.jpg") - Number(b.nome === "montagem.jpg"));
  const loaded = await Promise.all(ordered.map(async (item) => {
    if (!ID.test(item.id)) throw new Error("Foto inválida.");
    if (!/^(montagem|foto-([1-9]|[12][0-9]|3[01]))\.jpg$/.test(item.nome)) throw new Error("Nome de foto inválido.");
    const r = await fetch(`${API}/i/${item.id}`);
    if (!r.ok) throw new Error(r.status === 410 ? "Este link expirou. Procure o pessoal da cabine." : "Não foi possível carregar todas as fotos. Atualize a página para tentar novamente.");
    const blob = await r.blob(), name = item.nome;
    return { file: new File([blob], name, { type: "image/jpeg" }), bytes: new Uint8Array(await blob.arrayBuffer()), name, title: name === "montagem.jpg" ? "Montagem" : `Foto ${name.match(/\d+/)[0]}` };
  }));
  const container = document.getElementById("fotos");
  for (const item of loaded) {
    files.push(item.file);
    const article = document.createElement("article"), img = document.createElement("img"), title = document.createElement("h2"), buttons = document.createElement("div");
    const url = URL.createObjectURL(item.file); urls.push(url); img.src = url; img.alt = item.title;
    title.textContent = item.title; buttons.className = "buttons";
    const download = document.createElement("button"); download.textContent = "Salvar foto"; download.onclick = () => save(item.file, item.name); buttons.append(download);
    if (canShare([item.file])) { const button = document.createElement("button"); button.className = "secondary"; button.textContent = "Compartilhar"; button.onclick = () => share([item.file]); buttons.append(button); }
    article.append(img, title, buttons); container.append(article);
  }
  status.textContent = `${files.length} ${files.length === 1 ? "imagem disponível" : "imagens disponíveis"} até ${new Date(gallery.expira).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.`;
  document.getElementById("acoes").hidden = false;
  let archive;
  document.getElementById("baixar-todas").onclick = () => { archive ??= zip(loaded); save(archive, "fotos-luxclick.zip"); message.textContent = "Download solicitado. O arquivo ZIP reúne todas as imagens desta galeria."; };
  if (canShare(files)) { const button = document.getElementById("compartilhar-todas"); button.hidden = false; button.onclick = () => share(files); }
}
load().catch(error => { status.textContent = error.message || "Não foi possível carregar suas fotos. Tente novamente."; });
