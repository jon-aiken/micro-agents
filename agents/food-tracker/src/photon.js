const ID = /^pho_(?:msg|spc|usr|att)_[0-9a-z]+$/;
function checkId(id) { if (typeof id !== 'string' || !ID.test(id)) throw new Error('Invalid Photon identifier'); return id; }
export function extractMessage(event, projectId, senderId) {
  const m = event?.data?.object;
  if (event?.type !== 'message.received' || event.data.projectId !== projectId || m?.sentBy?.kind !== 'human' || m.sentBy.id !== senderId || m.space?.kind !== 'direct' || !['whatsapp','whatsapp_personal','whatsapp-personal'].includes(m.platform)) return null;
  checkId(m.id); checkId(m.space.id); checkId(m.receivedBy?.id);
  const parts = m.content?.type === 'group' ? m.content.parts : [m.content];
  if (!Array.isArray(parts)) throw new Error('Invalid message content');
  const images = parts.filter(p => p?.type === 'attachment');
  if (images.length > 1) throw new Error('Only one attachment per message is supported');
  const attachmentId = images[0]?.attachmentId ?? images[0]?.attachment?.id ?? null;
  if (images.length) checkId(attachmentId);
  return { id: m.id, spaceId: m.space.id, agentId: m.receivedBy.id, text: parts.filter(p => p?.type === 'text').map(p => p.text || '').join('\n'), attachmentId, receivedAt: m.createdAt ?? new Date().toISOString() };
}
export function photonClient({ projectId, apiKey, fetchImpl = fetch }) {
  const root = `https://api.photon.codes/v1/projects/${encodeURIComponent(projectId)}`;
  return {
    async download(id) {
      checkId(id); let r, mime;
      for (let attempt = 0; attempt < 4; attempt++) {
        r = await fetchImpl(`${root}/attachments/${id}/content`, { headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30000) });
        mime = r.headers.get('content-type')?.split(';')[0];
        if (r.ok && ['image/jpeg','image/png','image/webp'].includes(mime)) break;
        if (attempt === 3 || !(r.status === 409 || (r.ok && (!mime || mime === 'application/octet-stream')))) break;
        await r.body?.cancel(); await new Promise(resolve => setTimeout(resolve, 3000));
      }
      if (!r.ok) throw new Error(`Photon attachment failed: HTTP ${r.status}`);
      if (!['image/jpeg','image/png','image/webp'].includes(mime)) throw new Error('Unsupported image type');
      const length = Number(r.headers.get('content-length')); if (length > 8_000_000) throw new Error('Image is too large');
      const bytes = Buffer.from(await r.arrayBuffer()); if (bytes.length > 8_000_000) throw new Error('Image is too large');
      return { mime, bytes };
    },
    async send(message, text) {
      const r = await fetchImpl(`${root}/messages`, { method: 'POST', headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': `food-reply-v2-${message.id}` }, body: JSON.stringify({ spaceId: message.spaceId, senderId: message.agentId, content: { type: 'text', format: 'plain', text } }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`Photon send failed: HTTP ${r.status}`);
      return r.json();
    }
  };
}
