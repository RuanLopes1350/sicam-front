// Gera um UUID versão 4, usado como chave de idempotência e como identificador de cada requisição.
//
// Atenção: crypto.randomUUID só existe em páginas seguras (HTTPS ou localhost). Na rede interna o sistema pode rodar
// em HTTP, e lá ele NÃO existe. Por isso o plano B usa crypto.getRandomValues (que existe em HTTP) e, só em último
// caso, Math.random. Nunca devolver um valor fixo: duas requisições com a mesma chave e parâmetros diferentes são
// recusadas pela API ("chave já utilizada com parâmetros diferentes").
export function generateUuidV4(): string {
	const cryptoApi = globalThis.crypto;
	if (typeof cryptoApi?.randomUUID === 'function') {
		return cryptoApi.randomUUID();
	}

	const bytes = new Uint8Array(16);
	if (typeof cryptoApi?.getRandomValues === 'function') {
		cryptoApi.getRandomValues(bytes);
	} else {
		for (let position = 0; position < bytes.length; position += 1) {
			bytes[position] = Math.floor(Math.random() * 256);
		}
	}

	// Marca a versão 4 e a variante, como manda o formato do UUID
	bytes[6] = (bytes[6]! & 0x0f) | 0x40;
	bytes[8] = (bytes[8]! & 0x3f) | 0x80;

	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
	return [hex.slice(0, 4), hex.slice(4, 6), hex.slice(6, 8), hex.slice(8, 10), hex.slice(10, 16)]
		.map((part) => part.join(''))
		.join('-');
}
