/* خلط اختيارات سؤال اختياري: الاختيارات والأشكال وأسباب الغلط بتتحرك مع بعض والإجابة الصحيحة بتتتبع مكانها الجديد */
export function shuffleOptions(q, rnd = Math.random) {
  if (q.type !== 'mcq' || q.correct == null) return q;
  const order = q.options.map((_, k) => k);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  q.options = order.map(k => q.options[k]);
  if (q.optFigs) q.optFigs = order.map(k => q.optFigs[k]);
  if (q.why) q.why = order.map(k => q.why[k]);
  q.correct = order.indexOf(q.correct);
  return q;
}
