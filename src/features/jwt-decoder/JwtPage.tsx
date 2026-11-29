import { useState } from 'react';
import { decodeJwt, type DecodedJwt } from '../../core/jwt/decode';

const CLAIMS = ['iss', 'sub', 'aud', 'exp', 'nbf', 'iat', 'jti'] as const;

function valueText(value: unknown): string {
    return typeof value === 'string' ? value : JSON.stringify(value) ?? 'null';
}

function timestampText(value: unknown): string | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    const date = new Date(value * 1000);
    return Number.isNaN(date.getTime()) ? null : `${date.toISOString()} · ${date.toLocaleString()}`;
}

export default function JwtPage() {
    const [token, setToken] = useState('');
    const [showToken, setShowToken] = useState(false);
    const [decoded, setDecoded] = useState<DecodedJwt | null>(null);
    const [error, setError] = useState('');
    const [status, setStatus] = useState('');
    const [manualCopyValue, setManualCopyValue] = useState<string | null>(null);

    function decode() {
        setError('');
        setStatus('');
        setDecoded(null);
        if (token.length > 1_000_000) {
            setError('Token exceeds the 1 MB input limit');
            return;
        }
        try {
            setDecoded(decodeJwt(token.trim()));
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Could not decode JWT');
        }
    }

    async function copy(value: string) {
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(value);
            setStatus('Copied to clipboard');
        } catch {
            setManualCopyValue(value);
            setStatus('Clipboard unavailable here. Select the text and copy it manually.');
        }
    }

    const expiration = decoded?.payload.exp;
    const expirationStatus = !decoded || !('exp' in decoded.payload)
        ? 'No expiration claim'
        : typeof expiration !== 'number' || !Number.isFinite(expiration)
            ? 'Invalid expiration'
            : Date.now() >= expiration * 1000 ? 'Expired' : 'Not expired';

    return (
        <section className="page tool-page" aria-labelledby="jwt-title">
            <div className="tool-heading"><div><p className="eyebrow">SECURITY</p><h1 id="jwt-title">JWT Decoder</h1></div></div>
            <p className="security-notice" role="note">Decoding a JWT does not verify its signature or establish that the token is authentic.</p>
            <label className="field-label" htmlFor="jwt-token">Compact JWS token</label>
            <div className="jwt-input-row">
                <input id="jwt-token" aria-label="JWT input" type={showToken ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste a three-part token" />
                <button className="button secondary" type="button" aria-pressed={showToken} onClick={() => setShowToken(!showToken)}>{showToken ? 'Hide' : 'Reveal'}</button>
                <button className="button primary" type="button" onClick={decode}>Decode JWT</button>
                <button className="button quiet" type="button" onClick={() => { setToken(''); setDecoded(null); setError(''); setManualCopyValue(null); setStatus('Cleared'); }}>Clear</button>
            </div>
            <p className="muted-note">Three-part compact JWS only. Five-part JWE is not supported. Input is not saved.</p>
            {error && <p className="error-message" role="alert">{error}</p>}
            {status && <p className="status-text" role="status">{status}</p>}
            {manualCopyValue !== null && <label className="manual-copy-field">Manual copy<textarea aria-label="Text to copy manually" readOnly value={manualCopyValue} onFocus={(event) => event.currentTarget.select()} /></label>}
            {decoded && <div className="jwt-results">
                <section className="results-panel">
                    <div className="panel-heading"><strong>Claims</strong><span className={`claim-status ${expirationStatus === 'Expired' ? 'expired' : expirationStatus === 'Not expired' ? 'active' : ''}`}>{expirationStatus}</span></div>
                    <dl className="claim-grid">
                        {CLAIMS.filter((claim) => claim in decoded.payload).map((claim) => <div className="claim-item" key={claim}>
                            <dt>{claim}</dt>
                            <dd>{claim === 'exp' || claim === 'nbf' || claim === 'iat'
                                ? timestampText(decoded.payload[claim]) ?? valueText(decoded.payload[claim])
                                : valueText(decoded.payload[claim])}</dd>
                            <button className="copy-small" type="button" aria-label={`Copy ${claim}`} onClick={() => void copy(valueText(decoded.payload[claim]))}>Copy</button>
                        </div>)}
                    </dl>
                </section>
                <div className="jwt-json-grid">
                    <JsonPanel title="Header" value={decoded.header} onCopy={() => void copy(JSON.stringify(decoded.header, null, 2))} />
                    <JsonPanel title="Payload" value={decoded.payload} onCopy={() => void copy(JSON.stringify(decoded.payload, null, 2))} />
                </div>
                <section className="results-panel"><div className="panel-heading"><strong>Encoded signature</strong><button className="copy-small" type="button" onClick={() => void copy(decoded.signature)}>Copy</button></div><code className="signature-text">{decoded.signature}</code></section>
            </div>}
        </section>
    );
}

function JsonPanel({ title, value, onCopy }: { title: string; value: Record<string, unknown>; onCopy: () => void }) {
    return <section className="results-panel"><div className="panel-heading"><strong>{title}</strong><button className="copy-small" type="button" onClick={onCopy}>Copy</button></div><pre className="json-preview">{JSON.stringify(value, null, 2)}</pre></section>;
}