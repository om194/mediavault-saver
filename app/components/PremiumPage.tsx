"use client";

import { motion } from "framer-motion";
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
        <motion.section className="premium-hero" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}>
          <motion.div className="premium-crown-orbit" aria-hidden="true" variants={{ hidden: { opacity: 0, scale: 0.82 }, show: { opacity: 1, scale: 1, transition: { duration: 0.32 } } }}>
            <span className="premium-crown-halo" />
            <Crown size={67} strokeWidth={1.5} />
            <Sparkles className="premium-spark premium-spark-one" size={17} />
            <Sparkles className="premium-spark premium-spark-two" size={13} />
          </motion.div>
          <span className="premium-kicker"><Sparkles size={14} /> A NEW WAY TO SAVE</span>
          <motion.h1 variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.24 } } }}>Unlock <span>SnapSave Pro</span></motion.h1>
          <motion.p variants={{ hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>Discover a more considered way to save your favorite moments. Explore SnapSave’s current tools while Pro plans are being prepared.</motion.p>
          <div className="premium-hero-note"><Check size={14} /> No subscription is active or required to use current features</div>
        </motion.section>

        <section className="premium-benefits" aria-labelledby="premium-benefits-title">
          <div className="premium-section-title">
            <span className="premium-section-icon"><Film size={18} /></span>
            <div><h2 id="premium-benefits-title">Made for your media</h2><p>Real tools currently available in SnapSave</p></div>
          </div>
          <motion.div className="premium-feature-grid" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.055 } } }}>
            {features.map(({ title, description, Icon, status }) => (
              <motion.article className={`premium-feature-card ${status !== "Available now" ? "future" : ""}`} key={title} variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.2 } } }}>
                <span className="premium-feature-icon"><Icon size={21} /></span>
                <span className="premium-feature-copy"><strong>{title}</strong><small>{description}</small></span>
                <span className="premium-feature-status">{status}</span>
              </motion.article>
            ))}
          </motion.div>
        </section>

        <motion.section className="premium-plan-card" aria-labelledby="premium-plan-title" initial={{ opacity: 0, y: 12, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.28, delay: 0.14, ease: "easeOut" }}>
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
          <motion.ul className="premium-plan-details" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}>
            {["Current download tools remain available", "Choose source-provided formats and quality", "No payment is collected in this app"].map((item) => (
              <motion.li key={item} variants={{ hidden: { opacity: 0, x: -5 }, show: { opacity: 1, x: 0, transition: { duration: 0.18 } } }}><Check size={15} /> {item}</motion.li>
            ))}
          </motion.ul>
          <motion.button type="button" className="premium-upgrade-button" onClick={onUpgrade} whileHover={{ scale: 1.015 }} whileTap={{ scale: 0.975 }}>
            <Crown size={19} /> Upgrade to Pro <Sparkles size={15} />
          </motion.button>
          <p className="premium-payment-note">Payment integration is not configured. This button will not start a subscription.</p>
        </motion.section>

        <footer className="premium-footer"><span><Check size={13} /> Clear, honest plan details</span><span>SnapSave · Membership preview</span></footer>
      </main>
    </div>
  );
}
