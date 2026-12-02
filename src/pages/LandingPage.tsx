import { useState } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CalendarCheck2, Check, ChevronDown, CircleHelp,
  HeartHandshake, HeartPulse, Leaf, LockKeyhole, Menu, MessageCircleHeart, ShieldCheck,
  Sparkles, Stethoscope, X,
} from 'lucide-react';
import { Logo } from '../components/Brand';

const questions = [
  { q: 'Can Carewise diagnose what I have?', a: 'No. Carewise shares general information and can help you make sense of a report or prescription, but it is not a diagnostic tool. A licensed healthcare professional can evaluate your symptoms and personal history.' },
  { q: 'Is this chat connected to a doctor?', a: 'No. Carewise is an AI guide powered by Google’s Gemini, and it is not connected to a clinician. For anything urgent, call your local emergency number or see a doctor.' },
  { q: 'What if I need help right now?', a: 'For severe, rapidly worsening, or life-threatening symptoms, contact your local emergency services. Do not wait for an online assistant.' },
];

function scrollToSection(id: string) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' });
    return;
  }
  gsap.to(window, { duration: 0.9, ease: 'power2.inOut', scrollTo: { y: `#${id}`, offsetY: 88 } });
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const goTo = (id: string) => {
    setMenuOpen(false);
    scrollToSection(id);
  };

  return (
    <main className="landing-page">
      <header className="site-header">
        <div className="header-inner page-width">
          <Logo />
          <nav className={`main-nav ${menuOpen ? 'main-nav-open' : ''}`} aria-label="Main navigation">
            <button className="nav-link" onClick={() => goTo('how-it-works')}>How it works</button>
            <button className="nav-link" onClick={() => goTo('care-values')}>Our approach</button>
            <button className="nav-link" onClick={() => goTo('faq')}>FAQs</button>
            <div className="mobile-nav-actions">
              <Link to="/sign-in" className="nav-link" onClick={() => setMenuOpen(false)}>Sign in</Link>
              <Link to="/sign-up" className="button button-primary" onClick={() => setMenuOpen(false)}>Create account <ArrowUpRight size={16} /></Link>
            </div>
          </nav>
          <div className="header-actions">
            <Link to="/sign-in" className="header-signin">Sign in</Link>
            <Link to="/sign-up" className="button button-primary header-cta">Let’s talk <ArrowUpRight size={16} /></Link>
          </div>
          <button className="menu-toggle" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </header>

      <section className="hero page-width">
        <div className="hero-copy">
          <div className="eyebrow page-arrive"><span className="eyebrow-dot" /> YOUR HEALTH, WITH A LITTLE MORE HEART</div>
          <h1 className="hero-title page-arrive">A little more clarity.<br /><em>A lot more care.</em></h1>
          <p className="hero-description page-arrive">Make sense of the questions on your mind and feel more prepared for the conversations that matter—with a thoughtful health companion by your side.</p>
          <div className="hero-actions page-arrive">
            <Link to="/chat" className="button button-primary button-large">Meet your companion <ArrowRight size={18} /></Link>
            <button className="text-action" onClick={() => goTo('how-it-works')}>See how it works <ArrowDownRight size={16} /></button>
          </div>
          <div className="hero-proof page-arrive">
            <div className="proof-icons" aria-hidden="true"><span><HeartPulse size={15} /></span><span><Leaf size={14} /></span><span><ShieldCheck size={14} /></span></div>
            <p>Made to support—not replace—your care team.</p>
          </div>
        </div>

        <div className="hero-art page-arrive" aria-label="Illustration of a Carewise health conversation">
          <div className="art-halo" />
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-leaf leaf-one"><Leaf size={48} strokeWidth={1.15} /></div>
          <div className="art-leaf leaf-two"><Leaf size={32} strokeWidth={1.1} /></div>
          <div className="art-sun" />
          <div className="art-small-stem" aria-hidden="true"><svg viewBox="0 0 122 172" fill="none"><path d="M55 170C55 120 69 77 111 38M55 141C38 111 26 83 16 50" stroke="#657A62" strokeWidth="2.5" strokeLinecap="round"/><path d="M75 91C72 67 92 48 116 48C115 72 100 90 75 91ZM36 104C14 99 4 78 12 57C32 64 42 83 36 104Z" fill="#9CAF8D" stroke="#657A62" strokeWidth="1.7" strokeLinejoin="round"/></svg></div>
          <div className="conversation-card">
            <div className="conversation-top"><div className="conversation-avatar"><HeartPulse size={19} /></div><div><strong>Your Carewise guide</strong><span><i /> Here to help you feel prepared</span></div><button aria-label="More conversation options" className="more-dots">···</button></div>
            <div className="conversation-divider" />
            <div className="conversation-message message-guide"><span className="message-label">CAREWISE GUIDE</span><p>Hi, I’m glad you’re here. What’s on your mind today?</p></div>
            <div className="conversation-message message-person"><p>I have a few questions for my next appointment.</p></div>
            <div className="conversation-message message-guide message-guide-small"><p>We can help you organize them, one at a time.</p></div>
            <div className="conversation-compose"><span>Ask a question...</span><span className="compose-send"><ArrowUpRight size={16} /></span></div>
            <div className="conversation-footer"><ShieldCheck size={13} /> Carewise shares general information</div>
          </div>
          <div className="art-floating-note note-top"><span className="note-icon"><MessageCircleHeart size={17} /></span><span>Here for the<br /><strong>questions big & small</strong></span></div>
          <div className="art-floating-note note-bottom"><span className="note-icon note-peach"><CalendarCheck2 size={17} /></span><span>Feel ready for<br /><strong>your next visit</strong></span></div>
          <div className="art-scribble" aria-hidden="true">♡</div>
        </div>
      </section>

      <div className="trust-strip">
        <div className="page-width trust-inner"><span>A MORE HUMAN WAY TO GET ORIENTED</span><div className="trust-line" /><p>Curiosity is a good place to start.</p></div>
      </div>

      <section id="care-values" className="care-section page-width section-space">
        <div className="section-intro" data-reveal>
          <span className="eyebrow"><span className="eyebrow-dot" /> CARE THAT MEETS YOU WHERE YOU ARE</span>
          <h2>Because feeling heard<br />is part of <em>feeling cared for.</em></h2>
          <p>Healthcare can come with a lot of unknowns. Carewise makes room for the questions, the what-ifs, and the “I’m not sure where to start” moments.</p>
          <Link to="/chat" className="text-action dark-action">Start a conversation <ArrowRight size={17} /></Link>
        </div>
        <div className="value-cards">
          <article className="value-card value-card-sage" data-reveal><div className="value-icon"><HeartHandshake size={23} /></div><span className="value-number">01 — A GENTLER START</span><h3>Bring the questions<br />you haven’t asked yet.</h3><p>Explore general health information in a calm, approachable space—without pressure to have it all figured out.</p><span className="card-ornament ornament-heart">♡</span></article>
          <article className="value-card value-card-peach" data-reveal><div className="value-icon"><ClipboardIcon /></div><span className="value-number">02 — A CLEARER NEXT STEP</span><h3>Feel more ready<br />for the real conversation.</h3><p>Collect your thoughts and organize topics you may want to bring to a qualified healthcare professional.</p><span className="card-ornament ornament-sun" /></article>
          <article className="value-card value-card-cream" data-reveal><div className="value-icon"><ShieldCheck size={22} /></div><span className="value-number">03 — CARE WITH BOUNDARIES</span><h3>Helpful context.<br />Honest about its limits.</h3><p>Carewise is designed to support your journey—not diagnose, prescribe, or stand in for professional care.</p><span className="card-ornament ornament-flower">✳</span></article>
        </div>
      </section>

      <section id="how-it-works" className="steps-section">
        <div className="page-width steps-layout">
          <div className="steps-heading" data-reveal><span className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> SMALL STEPS, MORE CLARITY</span><h2>Start wherever<br />you are.</h2><p>No perfect phrasing, no checklist to get through. Just a thoughtful place to begin.</p><Link to="/chat" className="button button-light">Start a conversation <ArrowRight size={17} /></Link></div>
          <div className="steps-list">
            <article className="step-item" data-reveal><span className="step-no">01</span><div><h3>Share what’s on your mind</h3><p>Ask a question or choose a prompt. It’s okay if you’re still figuring out the words.</p></div><span className="step-symbol"><MessageCircleHeart size={22} /></span></article>
            <article className="step-item" data-reveal><span className="step-no">02</span><div><h3>Explore general information</h3><p>Use clear, approachable context to help you think through what you want to ask next.</p></div><span className="step-symbol"><Sparkles size={22} /></span></article>
            <article className="step-item" data-reveal><span className="step-no">03</span><div><h3>Bring your questions with you</h3><p>Keep the conversation as a starting point for a real discussion with your care team.</p></div><span className="step-symbol"><Stethoscope size={22} /></span></article>
            <div className="steps-note"><LockKeyhole size={15} /> Your conversations and documents are saved to your private account, and you can delete them at any time.</div>
          </div>
        </div>
      </section>

      <section className="promise-section page-width section-space" data-reveal>
        <div className="promise-seal"><HeartPulse size={37} strokeWidth={1.4} /><span>A LITTLE MORE<br />CARE, ALWAYS</span></div>
        <div className="promise-copy"><span className="eyebrow"><span className="eyebrow-dot" /> OUR PROMISE TO YOU</span><h2>Warmth matters.<br /><em>So do boundaries.</em></h2><p>Health is personal. We believe a supportive experience should be clear about what it can—and cannot—do. Carewise offers general information and question-organizing support. It does not diagnose, treat, or provide emergency care.</p><Link to="/chat" className="text-action dark-action">Read the safety note in chat <ArrowRight size={16} /></Link></div>
        <div className="promise-side"><div className="promise-side-icon"><CircleHelp size={22} /></div><p>For medical advice, diagnosis, or treatment, speak with a qualified healthcare professional.</p><div className="promise-side-rule" /><span>IN AN EMERGENCY?</span><strong>Contact your local emergency services.</strong></div>
      </section>

      <section id="faq" className="faq-section page-width section-space">
        <div className="faq-heading" data-reveal><span className="eyebrow"><span className="eyebrow-dot" /> GOOD QUESTIONS, HONEST ANSWERS</span><h2>A few things you<br />might be wondering.</h2><p>Not seeing what you need? Start a conversation and ask.</p><Link to="/chat" className="text-action dark-action">Open the chat <ArrowRight size={16} /></Link></div>
        <div className="faq-list" data-reveal>{questions.map((item, index) => <article className={`faq-item ${openFaq === index ? 'faq-open' : ''}`} key={item.q}><button className="faq-question" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span>{item.q}</span><ChevronDown size={19} /></button>{openFaq === index && <p className="faq-answer">{item.a}</p>}</article>)}</div>
      </section>

      <section className="closing-cta page-width" data-reveal><div className="closing-cta-inner"><div className="closing-orb" /><div className="closing-content"><span className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> ONE QUESTION IS A GREAT BEGINNING</span><h2>Let’s make room<br />for <em>what’s on your mind.</em></h2><p>Start a conversation whenever you are ready.</p><Link to="/chat" className="button button-light button-large">Meet your companion <ArrowRight size={18} /></Link></div><div className="closing-flower" aria-hidden="true">✳</div></div></section>

      <footer className="site-footer"><div className="page-width footer-top"><div className="footer-brand-block"><Logo /><p>A little more clarity.<br />A lot more care.</p></div><div className="footer-links"><div><span>EXPLORE</span><button onClick={() => goTo('how-it-works')}>How it works</button><button onClick={() => goTo('care-values')}>Our approach</button><Link to="/chat">Chat</Link></div><div><span>YOUR ACCOUNT</span><Link to="/sign-in">Sign in</Link><Link to="/sign-up">Create an account</Link></div><div><span>PLEASE REMEMBER</span><p>General information only.<br />Not for emergencies.</p><a href="#faq" onClick={(event) => { event.preventDefault(); goTo('faq'); }}>Read our FAQs</a></div></div></div><div className="page-width footer-bottom"><span>© 2025 Carewise. Made with care.</span><span>Not medical advice. Not a substitute for professional care.</span><a href="#top" onClick={(event) => { event.preventDefault(); if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) window.scrollTo({ top: 0, behavior: 'instant' }); else gsap.to(window, { duration: 0.8, scrollTo: { y: 0 }, ease: 'power2.inOut' }); }}>Back to top ↑</a></div></footer>
    </main>
  );
}

function ClipboardIcon() {
  return <span className="clipboard-icon"><Check size={19} strokeWidth={2.1} /></span>;
}
