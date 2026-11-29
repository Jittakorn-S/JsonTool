export function decodePdfBase64(input: string, maxBytes: number): Uint8Array {
    let encoded = input.trim();
    if (/^data:/i.test(encoded)) {
        const dataUri = encoded.match(/^data:application\/pdf;base64,([\s\S]*)$/i);
        if (!dataUri) throw new Error('Expected a PDF Base64 data URI');
        encoded = dataUri[1];
    }

    const compact = encoded.replace(/\s/g, '');
    const unpadded = compact.replace(/=+$/, '');
    const padding = compact.length - unpadded.length;
    if (!unpadded || /[^A-Za-z0-9+/]/.test(unpadded) || padding > 2 || /=/.test(unpadded)
        || unpadded.length % 4 === 1
        || (padding > 0 && (compact.length % 4 !== 0 || padding !== (4 - unpadded.length % 4) % 4))) {
        throw new Error('Input contains invalid Base64 data');
    }
    if (Math.floor(unpadded.length * 3 / 4) > maxBytes) throw new Error('PDF exceeds the configured size limit');

    let binary: string;
    try {
        binary = atob(unpadded + '='.repeat((4 - unpadded.length % 4) % 4));
    } catch {
        throw new Error('Input contains invalid Base64 data');
    }
    if (binary.length > maxBytes) throw new Error('PDF exceeds the configured size limit');

    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
        throw new Error('Decoded content does not have a PDF signature');
    }
    return bytes;
}