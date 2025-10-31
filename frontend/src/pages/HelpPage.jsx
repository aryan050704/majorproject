export default function HelpPage() {
  return (
    <div className="grid" style={{ gridTemplateColumns:'260px 1fr' }}>
      <div></div>
      <div className="list">
        <h2 className="section-title">Help & Support</h2>
        <div className="grid" style={{ gridTemplateColumns:'repeat(12, 1fr)' }}>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>Quick Start</h3>
            <ol>
              <li>Open Optimize, paste your text, choose Mode/Goal, and click Optimize.</li>
              <li>Compare candidates and copy or favorite the best.</li>
              <li>Find past results in History; export or clear as needed.</li>
            </ol>
          </div>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>Shortcuts</h3>
            <ul>
              <li>Ctrl+Enter — Optimize</li>
              <li>Ctrl+C — Copy selected output</li>
              <li>Esc — Clear input</li>
            </ul>
          </div>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>FAQ</h3>
            <ul>
              <li>Why multiple models? To improve reliability and quality.</li>
              <li>What does Tokens Saved mean? Percent reduction vs original tokens.</li>
            </ul>
          </div>
          <div className="card" style={{ gridColumn:'span 6' }}>
            <h3>Tips</h3>
            <ul>
              <li>State your goal clearly: Professional, Concise, Creative.</li>
              <li>Use tones to steer style: Friendly, Formal, Urgent, etc.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
