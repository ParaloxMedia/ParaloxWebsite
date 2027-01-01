import { useEffect, useRef, useState } from 'react';

export default function JobsReportPreview({ data, onClose }) {
  const dialog = useRef(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { modal.close(); document.body.style.overflow = previous; };
  }, []);
  useEffect(() => {
    let cancelled=false, objectUrl;
    import('../lib/jobsPdf').then(({createJobsPdf}) => {
      if (cancelled) return;
      objectUrl=URL.createObjectURL(createJobsPdf(data).output('blob'));
      setUrl(objectUrl);
    }).catch(() => { if (!cancelled) setError('The PDF could not be created. Close this preview and try again.'); });
    return () => { cancelled=true; if(objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [data]);
  return <dialog ref={dialog} className="j27-report-dialog" aria-labelledby="j27-document-title" onCancel={onClose}>
    <div className="j27-document-toolbar"><div><small>YOUR PERSONAL FIELD GUIDE</small><h2 id="j27-document-title">Ready for your next chapter.</h2></div><button onClick={onClose} aria-label="Close report preview" className="j27-close" autoFocus>×</button></div>
    <div className="j27-document-actions">{url && <a className="j27-primary" href={url} download={`paralox-career-guide-${data.market}-${data.role.id}.pdf`}>Download PDF ↓</a>}<span>Three designed pages · A4 format</span></div>
    {error ? <p role="alert">{error}</p> : url ? <iframe src={url} title="Your career PDF report" /> : <p role="status">Preparing your PDF…</p>}
  </dialog>;
}
