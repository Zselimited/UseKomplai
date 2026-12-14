import Link from "next/link";
import Image from "next/image";
import {
  IconArrowRight,
  IconCheckCircle,
  IconLayers,
  IconBuilding,
  IconUsers,
  IconFileText,
  IconShield,
  IconChevronDown,
  IconBell,
} from "@/components/icons";

const STEPS = [
  { title: "Tell us about your business", body: "What kind of business it is, where you operate and whether you have staff." },
  { title: "Answer a few short questions", body: "Mostly yes or no. No tax terms you need to look up." },
  { title: "See what applies to you", body: "A list of the filings that likely apply to your business, and the ones that don't." },
  { title: "Stay ahead of the dates", body: "Save it to your dashboard and we'll remind you before each deadline." },
];

const AREAS = [
  {
    code: "CAC",
    name: "CAC annual returns",
    icon: IconBuilding,
    description: "Every registered business files these with the Corporate Affairs Commission each year, even in a year with no sales.",
  },
  {
    code: "VAT",
    name: "VAT",
    icon: IconLayers,
    description: "If you sell taxable goods or services, you may need to charge VAT and file a return every month.",
  },
  {
    code: "PAYE",
    name: "PAYE",
    icon: IconUsers,
    description: "If you pay staff, you take their income tax out of their salary and pay it to the state every month.",
  },
  {
    code: "WHT",
    name: "Withholding tax",
    icon: IconFileText,
    description: "Some payments to suppliers and contractors mean you keep back part of the payment as tax and send it on.",
  },
  {
    code: "CIT",
    name: "Company income tax",
    icon: IconShield,
    description: "Tax on your company's profit, filed once a year. Small companies may pay nothing but still have to file.",
  },
];

const FAQ = [
  {
    q: "What is Rulla?",
    a: "Rulla shows Nigerian businesses which compliance filings apply to them, when each one is due, and reminds them before the deadline.",
  },
  {
    q: "Do I need an account to check my business?",
    a: "No. You can do the check first. You only need an account if you want to save your results and get reminders.",
  },
  {
    q: "How does the check work?",
    a: "You answer questions about your business: what type it is, whether it's registered with CAC, whether you have staff, and a few more. Rulla then lists the filings that likely apply to you.",
  },
  {
    q: "Is this legal or tax advice?",
    a: "No. Rulla gives you general information so you understand where you stand. For decisions about your own business, speak to an accountant or a lawyer.",
  },
  {
    q: "What does Rulla cover right now?",
    a: "CAC annual returns, VAT, PAYE, withholding tax and company income tax. More are on the way.",
  },
];

export default function HomePage() {
  return (
    <main className="home">
      {/* Hero */}
      <section className="home-hero">
        <div className="container home-hero-grid">
          <div className="home-hero-copy">
            <p className="home-kicker">For Nigerian business owners</p>
            <h1>Know what your business owes, and when it&apos;s due.</h1>
            <p className="home-lead">
              CAC annual returns, VAT, PAYE, withholding tax, company income tax. Answer a few questions and Rulla shows
              you which ones apply to your business, with the dates.
            </p>
            <div className="home-cta-row">
              <Link href="/assessment" className="btn btn-lg home-btn-orange">
                Check my business
                <IconArrowRight className="btn-arrow" />
              </Link>
              <Link href="/#how-it-works" className="btn btn-lg home-btn-ghost">
                How it works
              </Link>
            </div>
            <p className="home-note">
              <IconCheckCircle /> Free to check. No account needed.
            </p>
          </div>

          <div className="home-hero-photo">
            <Image
              src="/images/owner-on-phone.jpg"
              alt="A business owner checking her phone on the way to work"
              fill
              priority
              sizes="(max-width: 900px) 90vw, 480px"
            />
            <div className="home-hero-card" aria-hidden="true">
              <span className="home-hero-card-icon">
                <IconBell />
              </span>
              <div>
                <strong>CAC annual returns</strong>
                <span>Due in 12 days</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* The problem */}
      <section className="section home-split">
        <div className="container home-split-grid">
          <div className="home-photo home-photo-tall">
            <Image
              src="/images/team-reviewing.jpg"
              alt="Three colleagues going through their business paperwork on a laptop"
              fill
              sizes="(max-width: 900px) 90vw, 460px"
            />
          </div>
          <div className="home-split-copy">
            <h2>Running a business is enough work.</h2>
            <p>
              Most owners only hear about a missed filing when the penalty notice arrives. By then the fines have been
              adding up for months.
            </p>
            <p>
              Rulla keeps every date in one place, explains each filing in plain English and reminds you before it&apos;s
              late. You spend less time worrying about paperwork and more time on the business.
            </p>
            <ul className="home-ticks">
              <li>
                <IconCheckCircle /> See only what applies to your business
              </li>
              <li>
                <IconCheckCircle /> Every deadline on one calendar
              </li>
              <li>
                <IconCheckCircle /> Reminders before each due date
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="section home-how" id="how-it-works">
        <div className="container home-split-grid is-flipped">
          <div className="home-split-copy">
            <h2>How it works</h2>
            <ol className="home-steps">
              {STEPS.map((step, i) => (
                <li key={step.title}>
                  <span className="home-step-num">{i + 1}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link href="/assessment" className="btn btn-primary btn-lg">
              Start the check
              <IconArrowRight className="btn-arrow" />
            </Link>
          </div>
          <div className="home-photo home-photo-tall">
            <Image
              src="/images/owner-at-laptop.jpg"
              alt="A business owner smiling as she works through the questions on her laptop"
              fill
              sizes="(max-width: 900px) 90vw, 460px"
            />
          </div>
        </div>
      </section>

      {/* Fix it early */}
      <section className="home-banner">
        <Image src="/images/compliance-blocks.jpg" alt="" fill sizes="100vw" className="home-banner-bg" />
        <div className="container home-banner-inner">
          <h2>
            Fix compliance <span>before it becomes a crisis.</span>
          </h2>
          <p>Sorting it out early costs far less than sorting it out after the penalties.</p>
          <Link href="/assessment" className="btn btn-lg home-btn-orange">
            Check my business
            <IconArrowRight className="btn-arrow" />
          </Link>
        </div>
      </section>

      {/* What we cover */}
      <section className="section" id="compliance-areas">
        <div className="container">
          <div className="home-section-head">
            <h2>What Rulla covers</h2>
            <p>The five filings most Nigerian businesses deal with. The check tells you which ones are yours.</p>
          </div>
          <div className="home-areas">
            {AREAS.map((area) => (
              <Link href="/assessment" className="home-area" key={area.code}>
                <span className="home-area-icon">
                  <area.icon />
                </span>
                <h3>{area.name}</h3>
                <p>{area.description}</p>
                <span className="home-area-link">
                  Does this apply to me? <IconArrowRight />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section home-faq">
        <div className="container home-faq-grid">
          <div className="home-faq-side">
            <h2>Questions people ask</h2>
            <div className="home-photo home-photo-wide">
              <Image
                src="/images/founder-laptop-win.jpg"
                alt="A business owner celebrating at her laptop"
                fill
                sizes="(max-width: 900px) 90vw, 380px"
              />
            </div>
          </div>
          <div className="faq-list">
            {FAQ.map((item) => (
              <details className="faq-item" key={item.q}>
                <summary>
                  {item.q}
                  <IconChevronDown className="chevron" />
                </summary>
                <p className="faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Final call to action */}
      <section className="section">
        <div className="container">
          <div className="home-final">
            <div className="home-final-copy">
              <h2>Find out where your business stands today.</h2>
              <p>It takes a few minutes and costs nothing. You&apos;ll know what to file, and when.</p>
              <Link href="/assessment" className="btn btn-lg home-btn-orange">
                Check my business
                <IconArrowRight className="btn-arrow" />
              </Link>
            </div>
            <div className="home-final-photo">
              <Image
                src="/images/owner-celebrating.jpg"
                alt="A business owner celebrating in front of his laptop"
                fill
                sizes="(max-width: 900px) 90vw, 420px"
              />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
