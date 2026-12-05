import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowRight, BarChart3, BookOpenCheck, CalendarDays, Check, ChevronDown, CircleDollarSign, FileLock2, FolderKanban, Goal, Landmark, Menu, ShieldCheck, Sparkles, Target, TrendingUp, WalletCards, X } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ThemeToggle } from '../components/ThemeToggle'
import { landingImagery } from '../features/landing/imagery'
import { usePublicTheme } from '../features/landing/usePublicTheme'

const features = [
  { title: 'Goals & Vision', copy: 'Turn priorities into goals, milestones and visible progress.', icon: Goal, status: 'In the workspace' },
  { title: 'Income Streams', copy: 'Record expected, earned and received income separately.', icon: CircleDollarSign, status: 'In the workspace' },
  { title: 'Forex Trading Journal', copy: 'Log trades or import a CSV; review results from closed trades.', icon: TrendingUp, status: 'Manual & CSV' },
  { title: 'Investment Portfolio', copy: 'Track holdings, manual valuations and verified contributions.', icon: WalletCards, status: 'Manual records' },
  { title: 'Net Worth', copy: 'Bring dated asset and liability valuations into one view.', icon: BarChart3, status: 'In the workspace' },
  { title: 'Financial Forecasting', copy: 'Explore hypothetical what-if scenarios, not financial advice.', icon: ArrowDownRight, status: 'Planned' },
  { title: 'Software Workspace', copy: 'Organise projects, tasks, milestones and learning sessions.', icon: FolderKanban, status: 'In the workspace' },
  { title: 'Activities & Habits', copy: 'Plan routines and personal activities on your calendar.', icon: CalendarDays, status: 'In the workspace' },
  { title: 'AI Personal Analyst', copy: 'Planned optional Q&A grounded in your own ATLAS data.', icon: Sparkles, status: 'Not configured' },
  { title: 'Secure Document Vault', copy: 'Private document storage with owner-only access, record attachments, and short-lived download links.', icon: FileLock2, status: 'Private · sign in' },
  { title: 'Reports & Exports', copy: 'Account data export is not enabled yet; no export is promised today.', icon: BookOpenCheck, status: 'Planned' },
]

const showcases = [
  {
    eyebrow: 'FOREX JOURNAL',
    title: 'Learn from the record, not from a promise.',
    copy: 'Capture the context around a trade, then review the outcomes that are actually closed. Manual entry and CSV import are available; broker connections are not configured.',
    bullets: ['Journal notes and before/after media', 'Closed-trade analytics, with open trades kept separate', 'Deposits never treated as trading profit'],
    image: landingImagery.forex,
  },
  {
    eyebrow: 'INVESTMENTS',
    title: 'Keep contributions distinct from returns.',
    copy: 'Track confirmed external deposits toward the contribution target while keeping purchases, transfers and valuations in their own lanes.',
    bullets: ['Contribution progress uses eligible, confirmed deposits', 'Manual valuations do not change contributions', 'Original currency and saved conversion context stay visible'],
    image: landingImagery.contributions,
  },
  {
    eyebrow: 'NET WORTH',
    title: 'See a dated picture of what you record.',
    copy: 'Bring assets, liabilities and linked investment holdings into a single view. Add your own valuations; ATLAS does not invent market prices.',
    bullets: ['Record valuations when you have them', 'Linked portfolio values are counted once', 'Historical snapshots show change over time'],
    image: landingImagery.netWorth,
  },
]

const faqs = [
  {
    question: 'Is ATLAS free?',
    answer: 'There is no billing or paid tier configured in the app today. Access depends on the ATLAS instance and account you use.',
  },
  {
    question: 'Is my data private?',
    answer: 'The app uses per-user database access policies and private storage. Documents are available only to their owner; preview and download links expire after 60 seconds. Signed-in users can export their account data or request account deletion from Settings.',
  },
  {
    question: 'Does ATLAS connect to my broker?',
    answer: 'Broker and market-data integrations are optional and currently not configured. Manual trade entry and CSV import work today. ATLAS does not store broker passwords.',
  },
  {
    question: 'Does ATLAS give financial advice or place trades?',
    answer: 'No. It does not provide financial advice or execute trades. Any forecasting is hypothetical and should not be read as a promise or recommendation.',
  },
  {
    question: 'Can I use ATLAS on my phone?',
    answer: 'Yes. ATLAS is an installable web app on supported browsers, with a mobile navigation layout. Offline financial writes are not supported.',
  },
]

function DashboardPreview() {
  return (
    <div className="landing-preview" aria-label="Illustrative ATLAS dashboard preview with empty data">
      <div className="preview-sidebar">
        <div className="preview-brand"><span className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></span><strong>ATLAS</strong></div>
        <span className="preview-nav active"><Target size={15} /> Overview</span>
        <span className="preview-nav"><Goal size={15} /> Goals</span>
        <span className="preview-nav"><WalletCards size={15} /> Investments</span>
        <span className="preview-nav"><FolderKanban size={15} /> Projects</span>
        <span className="preview-nav"><CalendarDays size={15} /> Calendar</span>
      </div>
      <div className="preview-main">
        <div className="preview-topline">
          <span>Personal overview</span>
          <span className="preview-sample"><span /> Sample workspace</span>
        </div>
        <div className="preview-welcome">
          <div><small>YOUR COMMAND CENTRE</small><strong>A clear view, built from your records.</strong></div>
          <span className="preview-date">Overview</span>
        </div>
        <div className="preview-metrics">
          {['Goals', 'Income', 'Portfolio'].map((label) => (
            <div className="preview-metric" key={label}>
              <span>{label}</span>
              <strong>—</strong>
              <small>Add your own data</small>
            </div>
          ))}
        </div>
        <div className="preview-chart">
          <div className="preview-chart-head"><strong>Progress over time</strong><small>Illustrative view · no account data</small></div>
          <svg viewBox="0 0 640 150" role="img" aria-label="Illustrative decorative line with no account values">
            <path d="M12 120H628M12 82H628M12 44H628" />
            <path className="preview-chart-area" d="M12 115C72 112 86 83 145 92C201 101 216 50 273 68C326 84 350 96 404 63C452 35 482 60 523 44C562 30 589 39 628 18V150H12Z" />
            <path className="preview-chart-line" d="M12 115C72 112 86 83 145 92C201 101 216 50 273 68C326 84 350 96 404 63C452 35 482 60 523 44C562 30 589 39 628 18" />
          </svg>
        </div>
        <div className="preview-empty"><span><ShieldCheck size={15} /></span><small>Your dashboard starts empty and fills only with records you add.</small></div>
      </div>
    </div>
  )
}

function LearningProgressShowcase() {
 const weeklyHours=[1.5,2.2,2.8,3.4,3.1,4.2,5,4.6]
 const modules=[{name:'HTML foundations',progress:100},{name:'CSS & responsive design',progress:82},{name:'JavaScript fundamentals',progress:64},{name:'React & component design',progress:38},{name:'Backend APIs & databases',progress:16}]
 return <section className="landing-section learning-showcase" aria-labelledby="learning-showcase-title"><div className="landing-container">
 <div className="landing-section-heading"><div><p className="landing-kicker">LEARNING ANALYTICS</p><h2 id="learning-showcase-title">Make progress <em>visible.</em></h2></div><p>See how ATLAS turns learning sessions into useful progress indicators and course milestones.</p></div>
 <div className="learning-demo-grid">
 <article className="learning-demo-card"><div className="learning-demo-heading"><div><p className="landing-kicker">WEEKLY LEARNING HOURS</p><h3>Build a learning rhythm</h3></div><span className="sample-data-pill">Sample data</span></div><div className="learning-demo-stat"><strong>4.6h</strong><span>latest sample week</span></div>
 <svg className="learning-hours-chart" viewBox="0 0 560 190" role="img" aria-label="Sample weekly learning hours trend from 1.5 to 5 hours"><path className="learning-grid-line" d="M36 25H540M36 70H540M36 115H540M36 160H540"/><path className="learning-chart-area" d="M36 132 L108 116 L180 98 L252 78 L324 88 L396 52 L468 25 L540 38 L540 160 L36 160Z"/><path className="learning-chart-line" d="M36 132 L108 116 L180 98 L252 78 L324 88 L396 52 L468 25 L540 38"/>{weeklyHours.map((hour,index)=><circle key={index} cx={36+index*72} cy={160-hour*27} r="4" className="learning-chart-point"/>)}<g className="learning-chart-labels"><text x="36" y="182">W1</text><text x="180" y="182">W3</text><text x="324" y="182">W5</text><text x="468" y="182">W7</text><text x="540" y="182">W8</text></g></svg><p className="learning-demo-note">Illustrative weekly hours — not a real user's activity.</p></article>
 <article className="learning-demo-card"><div className="learning-demo-heading"><div><p className="landing-kicker">COURSE TRACKER</p><h3>Full-Stack Web Development</h3></div><span className="sample-data-pill">Sample course</span></div><div className="learning-course-summary"><strong>60%</strong><span>illustrative course completion</span></div><div className="learning-course-bars">{modules.map(module=><div className="learning-course-row" key={module.name}><div><span>{module.name}</span><strong>{module.progress}%</strong></div><div className="learning-course-track"><span style={{width:`${module.progress}%`}}/></div></div>)}</div><p className="learning-demo-note">Fictional course milestones used only to demonstrate the learning dashboard.</p></article>
 </div></div></section>
}
export function LandingPage() {
  const { session } = useAuth()
  const { theme, toggleTheme } = usePublicTheme()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    document.title = 'ATLAS — MAP YOUR LIFE. MASTER YOUR FUTURE.'
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (description) description.content = 'ATLAS is a private personal operating system for your goals, income, trading journal, investments and growth.'
  }, [])

  if (session) return <Navigate to="/overview" replace />

  const closeMenu = () => setMenuOpen(false)
  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <Link className="landing-brand" to="/" aria-label="ATLAS home">
            <span className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></span><span>ATLAS</span>
          </Link>
          <nav className={`landing-nav ${menuOpen ? 'open' : ''}`} aria-label="Main navigation">
            <a href="#features" onClick={closeMenu}>Features</a>
            <a href="#how-it-works" onClick={closeMenu}>How it works</a>
            <a href="#security" onClick={closeMenu}>Security</a>
            <a href="#faq" onClick={closeMenu}>FAQ</a>
          </nav>
          <div className="landing-header-actions">
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <Link className="landing-login" to="/login">Log in</Link>
            <Link className="landing-button landing-button-small" to="/register">Get started <ArrowRight size={16} /></Link>
          </div>
          <button className="landing-menu-button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-container landing-hero-grid">
            <div className="landing-hero-copy">
              <p className="landing-kicker"><span /> YOUR LIFE, CONNECTED</p>
              <h1>Map your life. <em>Master your future.</em></h1>
              <p className="landing-lede">One personal command centre for your finances, ambitions, work, learning and everyday progress.</p>
              <div className="landing-hero-actions">
                <Link className="landing-button" to="/register">Get started <ArrowRight size={17} /></Link>
                <Link className="landing-button-quiet" to="/login">Log in <ArrowRight size={16} /></Link>
              </div>
              <p className="landing-honesty"><ShieldCheck size={15} /> Your workspace starts empty. No invented numbers, no return promises.</p>
            </div>
            <DashboardPreview />
          </div>
          <div className="landing-hero-orb landing-hero-orb-one" aria-hidden="true" />
          <div className="landing-hero-orb landing-hero-orb-two" aria-hidden="true" />
        </section>

        <section className="landing-section landing-intro" id="what-is-lifeos">
          <div className="landing-container landing-intro-grid">
            <div>
              <p className="landing-kicker">YOUR PERSONAL WORLD</p>
              <h2>Bring every part of your life <em>into view.</em></h2>
            </div>
            <div className="landing-intro-copy">
              <p>ATLAS is a private personal operating system for managing life, wealth and performance in one place. Bring your plans and records together, then see how they connect over time. You decide what to add and what matters. ATLAS does not provide financial advice or execute trades.</p>
              <div className="landing-domain-list" aria-label="Areas ATLAS brings together">
                {['Profile', 'Goals', 'Income', 'Forex journal', 'Investments', 'Software projects', 'Habits', 'Net worth', 'Forecasting · planned', 'Private document vault'].map((item) => <span key={item}>{item}</span>)}
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section landing-features-section" id="features">
          <div className="landing-container">
            <div className="landing-section-heading">
              <div><p className="landing-kicker">YOUR LIFE, IN CONTEXT</p><h2>Designed to work <em>together.</em></h2></div>
              <p>Use the parts that fit your life. Anything not available yet is labelled plainly.</p>
            </div>
            <div className="landing-feature-grid">
              {features.map(({ title, copy, icon: Icon, status }) => (
                <article className="landing-feature-card" key={title}>
                  <span className="landing-feature-icon"><Icon size={20} aria-hidden="true" /></span>
                  <div className="landing-feature-title"><h3>{title}</h3><span>{status}</span></div>
                  <p>{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-showcases" aria-label="Explore ATLAS modules">
          <div className="landing-container">
            <div className="landing-section-heading">
              <div><p className="landing-kicker">BUILT AROUND YOUR RECORDS</p><h2>Clarity without <em>the noise.</em></h2></div>
              <p>Each module keeps its own context, with careful links between the things that belong together.</p>
            </div>
            {showcases.map((showcase, index) => (
              <article className={`landing-showcase ${index % 2 ? 'reverse' : ''}`} key={showcase.eyebrow}>
                <div className="landing-showcase-art">
                  <img src={showcase.image.src} alt={showcase.image.alt} width="880" height="620" loading="lazy" decoding="async" />
                  <span className="landing-art-caption">Original ATLAS illustration · no account data</span>
                </div>
                <div className="landing-showcase-copy">
                  <p className="landing-kicker">{showcase.eyebrow}</p>
                  <h3>{showcase.title}</h3>
                  <p>{showcase.copy}</p>
                  <ul>{showcase.bullets.map((bullet) => <li key={bullet}><Check size={16} aria-hidden="true" /><span>{bullet}</span></li>)}</ul>
                </div>
              </article>
            ))}
          </div>
        </section>

        <LearningProgressShowcase />
        <section className="landing-integrity">
          <div className="landing-container landing-integrity-inner">
            <span className="landing-integrity-icon"><Landmark size={23} /></span>
            <div>
              <p className="landing-kicker">BUILT FOR FINANCIAL INTEGRITY</p>
              <h2>Keep contributions, profits, transfers and returns in their <em>own lanes.</em></h2>
              <p>That separation helps avoid double-counting. Corrections are recorded as reversals and adjustments rather than silently overwriting posted entries. ATLAS does not promise outcomes.</p>
            </div>
            <div className="landing-integrity-mark" aria-hidden="true"><span>01</span><span>02</span><span>03</span><span>04</span></div>
          </div>
        </section>

        <section className="landing-section" id="how-it-works">
          <div className="landing-container">
            <div className="landing-section-heading landing-section-heading-centered">
              <div><p className="landing-kicker">A SIMPLE START</p><h2>From setup to <em>clearer reviews.</em></h2></div>
              <p>No need to fill every module. Start with one part of your life and add the rest when it helps.</p>
            </div>
            <div className="landing-steps">
              {[
                ['01', 'Set up your profile and goals', 'Add only the personal context and ambitions you want to track.'],
                ['02', 'Record your money and activity', 'Enter transactions, journal trades, log sessions and plan routines.'],
                ['03', 'Review insights and reports', 'Use the views built from your own records; planned tools stay clearly marked.'],
              ].map(([number, title, copy]) => (
                <article className="landing-step" key={number}>
                  <span>{number}</span><div><h3>{title}</h3><p>{copy}</p></div><ArrowRight size={17} aria-hidden="true" />
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-security" id="security">
          <div className="landing-container landing-security-grid">
            <div>
              <p className="landing-kicker">PRIVATE BY DESIGN</p>
              <h2>Your data is personal. The boundaries should be <em>clear.</em></h2>
              <p className="landing-section-copy">The application scopes database access to the signed-in user. Enabled avatar, trade and project media are stored privately. ATLAS does not store broker passwords, and broker connections are not configured.</p>
            </div>
            <div className="landing-security-list">
              <div><ShieldCheck size={19} /><span><strong>Per-user access policies</strong><small>Rows are scoped to their owner.</small></span></div>
              <div><FileLock2 size={19} /><span><strong>Private enabled media</strong><small>Signed access for avatar, trade and project files.</small></span></div>
              <div><WalletCards size={19} /><span><strong>No broker credentials</strong><small>Trading accounts store a masked reference, not a password.</small></span></div>
              <p>Private document storage, account export, and account deletion are available after signing in.</p>
            </div>
          </div>
        </section>

        <section className="landing-section landing-device">
          <div className="landing-container landing-device-card">
            <div>
              <p className="landing-kicker">MADE FOR THE WAY YOU WORK</p>
              <h2>Your ATLAS, <em>wherever you are.</em></h2>
              <p>Install ATLAS on a compatible phone or use it in your browser. The mobile workspace has touch-friendly navigation; financial changes still need a connection.</p>
            </div>
            <div className="landing-device-art" aria-label="Illustration of the responsive ATLAS workspace on desktop and phone">
              <div className="device-desktop"><span /><span /><span /><div><i /><i /><i /></div><b /></div>
              <div className="device-phone"><span /><div /><i /><i /><i /></div>
            </div>
          </div>
        </section>

        <section className="landing-section landing-faq" id="faq">
          <div className="landing-container landing-faq-grid">
            <div><p className="landing-kicker">GOOD QUESTIONS</p><h2>Know what ATLAS <em>does — and doesn’t.</em></h2></div>
            <div className="landing-faq-list">
              {faqs.map(({ question, answer }) => (
                <details key={question}>
                  <summary>{question}<ChevronDown size={18} aria-hidden="true" /></summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-cta">
          <div className="landing-container landing-cta-inner">
            <div><p className="landing-kicker">START WITH WHAT MATTERS</p><h2>Map every part of your life.</h2><p>Build your own view. Add only the records you choose.</p></div>
            <Link className="landing-button" to="/register">Get started <ArrowRight size={17} /></Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container">
          <div className="landing-footer-top">
            <Link className="landing-brand" to="/"><span className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></span><span>ATLAS</span></Link>
            <p>Your life. One world. One place to move forward.</p>
            <nav aria-label="Footer navigation">
              <a href="#features">Features</a><a href="#security">Security</a><a href="#faq">FAQ</a><Link to="/credits">Image credits</Link><Link to="/login">Log in</Link>
            </nav>
          </div>
          <div className="landing-footer-bottom"><span>© 2026 ATLAS</span><span>Not financial advice. ATLAS does not execute trades. Projections are hypothetical.</span></div>
        </div>
      </footer>
    </div>
  )
}
