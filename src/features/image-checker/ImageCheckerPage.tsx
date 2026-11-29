import { useEffect, useRef, useState } from 'react';
import { inspectImage } from '../../core/image/inspect';

type Result = { name: string; image: ReturnType<typeof inspectImage> };

export default function ImageCheckerPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const reader = useRef<FileReader | null>(null);

  useEffect(() => () => {
    reader.current?.abort();
  }, []);

  function chooseFile(file: File | undefined) {
    reader.current?.abort();
    reader.current = null;
    setResult(null);
    setError('');
    if (!file) return;

    const next = new FileReader();
    reader.current = next;
    next.onload = () => {
      if (reader.current !== next) return;
      if (!(next.result instanceof ArrayBuffer)) {
        setError('Could not read the file.');
        return;
      }
      setResult({ name: file.name, image: inspectImage(file.name, new Uint8Array(next.result)) });
    };
    next.onerror = () => {
      if (reader.current === next) setError('Could not read the file.');
    };
    next.readAsArrayBuffer(file.slice(0, 12));
  }

  return <section className="page tool-page" aria-labelledby="image-checker-title">
    <div className="tool-heading"><div><p className="eyebrow">FILE TOOLS</p><h1 id="image-checker-title">Image Type Checker</h1></div></div>
    <p className="muted-note">Choose a file to compare its extension with its image signature. The file stays in this browser.</p>
    <label className="field-label" htmlFor="image-checker-file">Choose image file</label>
    <input id="image-checker-file" type="file" onChange={(event) => chooseFile(event.currentTarget.files?.[0])} />
    <p className="muted-note">Supports JPEG, PNG, GIF, WebP, BMP and TIFF. Signature detection does not verify image integrity or safety.</p>
    {error && <p className="error-message" role="alert">{error}</p>}
    {result && <section className="results-panel" aria-live="polite">
      <div className="panel-heading"><strong>Result</strong></div>
      <p>File: {result.name}</p>
      {result.image ? <>
        <p>{result.image.matches ? 'The extension matches the detected image type.' : 'The extension does not match the detected image type.'}</p>
        <p>Detected type: {result.image.type}</p>
        <p>Expected extension: {result.image.extensions}</p>
      </> : <p>Unknown image type. The file signature is not recognized.</p>}
    </section>}
  </section>;
}
