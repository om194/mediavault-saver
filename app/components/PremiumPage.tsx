"use client";

import {
  ArrowDownToLine,
  AudioLines,
  Check,
  ChevronLeft,
  Clock3,
  Crown,
  Film,
  Layers3,
  Scissors,
  Sparkles,
  Video,
  WandSparkles,
} from "lucide-react";

type Props = {
  onBack: () => void;
  onUpgrade: () => void;
};

const features = [
  {
    title: "Video & Audio Formats",
    description: "Choose from formats available for each source.",
    Icon: AudioLines,
    status: "Available now",
  },
  {
    title: "Source-Based Quality",
    description: "Select a quality offered by the media source.",
    Icon: Video,
    status: "Available now",
  },
  {
    title: "Batch Link Fetching",
    description: "Fetch up to 10 links in one request.",
    Icon: Layers3,
    status: "Available now",
  },
  {
    title: "Clip Trimming",
    description: "Choose a start and end time before saving.",
    Icon: Scissors,
    status: "Available now",
  },
  {
    title: "On-Device History",
    description: "Keep a local record of your saved downloads.",
    Icon: Clock3,
    status: "Available now",
  },
  {
    title: "Premium Plan",
    description: "Subscription details will be shared when available.",
    Icon: WandSparkles,
    status: "Not available yet",
  },
];

export default function PremiumPage({ onBack, onUpgrade }: Props) {
  return (
    <div className="premium-page">
      <header className="premium-topbar">
        <a className="premium-brand" href="/" aria-label="SnapSave home">
          <span className="premium-brand-mark"><ArrowDownToLine size={23} strokeWidth={2.5} /></span>
          <span><strong>Snap<span>Save</span></strong><small>Download · Save · Share</small></span>
        </a>
        <button type="button" className="premium-back" onClick={onBack}><ChevronLeft size={16} /> Back</button>
      </header>

      <main className="premium-content">
        <section className="premium-hero">
          <div className="premium-crown-orbit" aria-hidden="true">
            <span className="premium-crown-halo" />
            <Crown size={67} strokeWidth={1.5} />
            <Sparkles className="premium-spark premium-spark-one" size={17} />
            <Sparkles className="premium-spark premium-spark-two" size={13} />
          </div>
          <span className="premium-kicker"><Sparkles size={14} /> A NEW WAY TO SAVE</span>
          <h1>Unlock <span>SnapSave Pro</span></h1>
          <p>Discover a more considered way to save your favorite moments. Explore SnapSave’s current tools while Pro plans are being prepared.</p>
          <div className="premium-hero-note"><Check size={14} /> No subscription is active or required to use current features</div>
        </section>

        <section className="premium-benefits" aria-labelledby="premium-benefits-title">
          <div className="premium-section-title">
            <span className="premium-section-icon"><Film size={18} /></span>
            <div><h2 id="premium-benefits-title">Made for your media</h2><p>Real tools currently available in SnapSave</p></div>
          </div>
          <div className="premium-feature-grid">
            {features.map(({ title, description, Icon, status }) => (
              <article className={`premium-feature-card ${status !== "Available now" ? "future" : ""}`} key={title}>
                <span className="premium-feature-icon"><Icon size={21} /></span>
                <span className="premium-feature-copy"><strong>{title}</strong><small>{description}</small></span>
                <span className="premium-feature-status">{status}</span>
              </article>
            ))}
          </div>
        </section>

        <section className="premium-plan-card" aria-labelledby="premium-plan-title">
          <div className="premium-plan-glow" aria-hidden="true" />
          <div className="premium-plan-top">
            <span className="premium-plan-icon"><Crown size={26} fill="currentColor" /></span>
            <span className="premium-plan-label">THE MEMBERSHIP PREVIEW</span>
          </div>
          <h2 id="premium-plan-title">SnapSave Pro</h2>
          <p className="premium-plan-description">A premium plan is in the works. Subscription features and availability have not been announced.</p>
          <div className="premium-price">
            <strong>Coming soon</strong>
            <span>Pricing and billing period not announced</span>
          </div>
          <div className="premium-plan-divider" />
          <ul className="premium-plan-details">
            <li><Check size={15} /> Current download tools remain available</li>
            <li><Check size={15} /> Choose source-provided formats and quality</li>
            <li><Check size={15} /> No payment is collected in this app</li>
          </ul>
          <button type="button" className="premium-upgrade-button" onClick={onUpgrade}>
            <Crown size={19} /> Upgrade to Pro <Sparkles size={15} />
          </button>
          <p className="premium-payment-note">Payment integration is not configured. This button will not start a subscription.</p>
        </section>

        <footer className="premium-footer"><span><Check size={13} /> Clear, honest plan details</span><span>SnapSave · Membership preview</span></footer>
      </main>
    </div>
  );
}
