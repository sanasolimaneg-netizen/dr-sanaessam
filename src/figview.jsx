import React, { useState } from 'react';
import { Modal, cx } from './ui.jsx';
import { useFigs, figSrc } from './figs.js';

/* شكل سؤال أو اختيار. شكل السؤال بيتكبّر بالضغط عليه، وشكل الاختيار بيفضل جزء من الاختيار نفسه (الضغط عليه بيختاره) */
function FigImg({ id, className, zoomable, print }) {
  const { map, status } = useFigs();
  const [zoom, setZoom] = useState(false);
  const c = map[id];
  if (!c) {
    const msg = status === 'err' ? 'مقدرتش أحمّل الشكل، اتأكد من النت وجرّب تاني.' : status === 'ready' ? 'الشكل ده لسه ما اترفعش.' : 'بيحمّل الشكل…';
    return <div className={cx('figbox', 'miss', className)} role="status">{msg}</div>;
  }
  const src = figSrc(c);
  const img = <img src={src} alt="شكل السؤال" loading={print ? 'eager' : 'lazy'} />;
  if (!zoomable || print) return <div className={cx('figbox', className)}>{img}</div>;
  return (
    <>
      <button type="button" className={cx('figbox', 'zoomable', className)} onClick={() => setZoom(true)} aria-label="كبّر الشكل">{img}</button>
      {zoom && (
        <Modal title="الشكل" onClose={() => setZoom(false)} footer={<button className="btn primary" onClick={() => setZoom(false)} data-autofocus>تمام</button>}>
          <div className="figzoom"><img src={src} alt="شكل السؤال" /></div>
        </Modal>
      )}
    </>
  );
}

export const QFig = ({ q, print }) => (q && q.fig ? <FigImg id={q.fig} className="qfig" zoomable print={print} /> : null);

/* نص الاختيار + شكله لو ليه شكل */
export function OptBody({ q, k, print }) {
  const f = q.optFigs && q.optFigs[k];
  const t = q.options[k];
  if (!f) return t;
  return <>{t ? <span className="ot-t">{t}</span> : null}<FigImg id={f} className="ofig" print={print} /></>;
}

/* سبب غلط الاختيار (بيظهر في المراجعة بس، ولاختيارات الغلط بس) */
export const Why = ({ q, k }) => (q.why && q.why[k] && k !== q.correct ? <div className="why"><b>ليه غلط؟</b> {q.why[k]}</div> : null);

/* وصف نصي قصير للاختيار (للأماكن اللي مفيهاش مساحة للشكل) */
export const optText = (q, k) => (q.options[k] || (q.optFigs && q.optFigs[k] ? '(شكل)' : ''));
