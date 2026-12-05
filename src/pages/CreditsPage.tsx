import { useEffect } from 'react'
import { ArrowLeft, Image } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ThemeToggle } from '../components/ThemeToggle'
import { landingImageCredits } from '../features/landing/imagery'
import { usePublicTheme } from '../features/landing/usePublicTheme'

export function CreditsPage() {
  const { theme, toggleTheme } = usePublicTheme()

  useEffect(() => {
    document.title = 'ATLAS — Image credits'
  }, [])

  return (
    <main className="credits-page">
      <header className="credits-header">
        <Link className="landing-brand" to="/"><span className="brand-mark"><img src={`${import.meta.env.BASE_URL}atlas-mark.svg`} alt="" /></span><span>ATLAS</span></Link>
        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </header>
      <section className="credits-content">
        <Link className="credits-back" to="/"><ArrowLeft size={16} /> Back to ATLAS</Link>
        <p className="landing-kicker">IMAGE SOURCES & ATTRIBUTION</p>
        <h1>Original artwork, clearly sourced.</h1>
        <p className="credits-intro">The landing page uses original vector illustrations created for ATLAS plus a licensed Unsplash cosmic background. The product illustrations are original vector artwork. The dark cosmic hero background is a third-party Unsplash photograph, used under the Unsplash License. The dashboard preview is a hand-built product mock-up with empty values and explicitly illustrative chart artwork.</p>
        <div className="credits-list">
          {landingImageCredits.map((credit) => (
            <article key={credit.slot} className="credits-card">
              <span className="credits-icon"><Image size={20} /></span>
              <div>
                <h2>{credit.slot === 'heroBackground' ? 'ATLAS cosmic hero background' : credit.slot === 'netWorth' ? 'Net worth showcase' : credit.slot === 'contributions' ? 'Contribution tracker showcase' : 'Forex journal showcase'}</h2>
                <p>{credit.alt}</p>
                <dl>
                  <div><dt>Source</dt><dd><a href={credit.src} target="_blank" rel="noreferrer">View source</a> · {credit.source}</dd></div>
                  <div><dt>Licence</dt><dd>{credit.license}</dd></div>
                  <div><dt>Purpose</dt><dd>Decorative product illustration; not real account data or performance.</dd></div>
                </dl>
              </div>
              <img src={credit.src} alt="" width="140" height="100" loading="lazy" decoding="async" />
            </article>
          ))}
        </div>
        <p className="credits-note">A single asset map at <code>src/features/landing/imagery.ts</code> controls the illustration slots and their alt text.</p>
      </section>
    </main>
  )
}
