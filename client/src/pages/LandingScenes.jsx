import { useEffect, useRef, useState } from 'react';
import Icon from '../lib/icons.jsx';

// Small drawn-and-moving pieces of the product for the landing page. Each plays only while it is on screen,
// and people who ask for reduced motion get the finished picture, still.
const still = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useInView() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.3 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return [ref, seen];
}

// Counts 0..last while active, rests on the last step, then starts over.
function useSteps(last, active, ms = 1400, rest = 2600) {
  const [step, setStep] = useState(still() ? last : 0);
  useEffect(() => {
    if (!active || still()) return undefined;
    const id = setTimeout(() => setStep((s) => (s >= last ? 0 : s + 1)), step >= last ? rest : ms);
    return () => clearTimeout(id);
  }, [step, active, last, ms, rest]);
  return step;
}

// Hero: one lead arrives and travels the whole pipeline.
export function LiveBoard({ c }) {
  const [ref, seen] = useInView();
  const step = useSteps(6, seen, 1500, 3000); // 1 toast, 2..5 the card in each stage, 6 rest
  const col = Math.min(Math.max(step - 2, 0), 3);
  return (
    <div className="lb" ref={ref} aria-hidden="true">
      <div className={`lb-toast${step === 1 ? ' on' : ''}`}><span className="lb-dot" />{c.toast}</div>
      <div className="lb-heads">{c.stages.map((s, i) => <div key={s} className={`lp-stage${i === 3 ? ' won' : ''}`}>{s}</div>)}</div>
      <div className="lb-body">
        <div className={`lb-card lb-travel${step >= 2 ? ' on' : ''}${col === 3 ? ' won' : ''}`} style={{ insetInlineStart: `calc(${col} * (25% + 2px))` }}>
          <strong>{c.lead}</strong>
          <span className="lb-meta">{col === 3 ? <>✓ {c.stages[3]}</> : col === 2 ? <bdi>{c.leadAmount}</bdi> : c.deals[3][1]}</span>
        </div>
        {c.deals.map(([name, src], i) => (
          <div key={name} className="lb-slot"><div className="lb-card"><strong>{name}</strong><span className="lb-meta">{src}</span></div></div>
        ))}
      </div>
      <div className="lb-foot"><span>{c.wonCount}</span><b>{step >= 5 ? 13 : 12}</b></div>
    </div>
  );
}

function Frame({ title, icon, children, innerRef }) {
  return (
    <div className="sc" ref={innerRef} aria-hidden="true">
      <div className="sc-head"><Icon name={icon} size={16} />{title}</div>
      <div className="sc-body">{children}</div>
    </div>
  );
}

// Step 1: everything that comes in lines up in one review list.
export function ReviewScene({ c }) {
  const [ref, seen] = useInView();
  const step = useSteps(5, seen, 1100);
  return (
    <Frame title={c.review} icon="review" innerRef={ref}>
      {c.items.map(([src, text], i) => (
        <div key={src} className={`sc-row${step > i ? ' on' : ''}${i === 0 && step >= 5 ? ' done' : ''}`}>
          <span className="sc-src">{src}</span>
          <span className="sc-text">{text}</span>
          {i === 0 && <span className="sc-act">{step >= 5 ? `✓ ${c.converted}` : c.convert}</span>}
        </div>
      ))}
    </Frame>
  );
}

// Step 2: new leads are handed out in turn.
export function DistributeScene({ c }) {
  const [ref, seen] = useInView();
  const step = useSteps(6, seen, 1200);
  const given = Math.min(step, 6);
  const turn = given ? (given - 1) % 3 : -1;
  return (
    <Frame title={c.distribute} icon="team" innerRef={ref}>
      <div key={given} className={`sc-lead${given ? ' fly' : ''}`}>{c.newLead} #{240 + given}</div>
      {c.agents.map((name, i) => {
        const count = 4 + Math.floor((given + 2 - i) / 3);
        return (
          <div key={name} className={`sc-agent${turn === i ? ' hit' : ''}`}>
            <span className="sc-avatar">{name[0]}</span><span>{name}</span>
            <span className="sc-count"><b>{count}</b> {c.leadsWord}</span>
          </div>
        );
      })}
    </Frame>
  );
}

// Step 3: the conversation, the assistant's suggestion, the follow-up task.
export function ChatScene({ c }) {
  const [ref, seen] = useInView();
  const step = useSteps(4, seen, 1500);
  return (
    <Frame title={c.chat} icon="inbox" innerRef={ref}>
      <div className={`sc-bubble in${step >= 1 ? ' on' : ''}`}>{c.msgIn}</div>
      <div className={`sc-ai${step >= 2 ? ' on' : ''}`}><Icon name="spark" size={14} />{c.ai}</div>
      <div className={`sc-bubble out${step >= 3 ? ' on' : ''}`}>{c.msgOut}</div>
      <div className={`sc-task${step >= 4 ? ' on' : ''}`}><Icon name="tasks" size={14} />{c.task}</div>
    </Frame>
  );
}

// Step 4: the quote goes out and the deal closes.
export function QuoteScene({ c }) {
  const [ref, seen] = useInView();
  const step = useSteps(4, seen, 1300);
  return (
    <Frame title={c.quote} icon="quotes" innerRef={ref}>
      {c.lines.map(([name, amount], i) => (
        <div key={name} className={`sc-line${step > i ? ' on' : ''}`}><span>{name}</span><bdi>{amount}</bdi></div>
      ))}
      <div className={`sc-line total${step >= 2 ? ' on' : ''}`}><span>{c.total}</span><bdi>4,500</bdi></div>
      <div className="sc-status">
        <span className={`sc-chip${step >= 3 ? ' on' : ''}`}>{c.sent}</span>
        <span className={`sc-chip won${step >= 4 ? ' on' : ''}`}>✓ {c.won}</span>
      </div>
    </Frame>
  );
}
