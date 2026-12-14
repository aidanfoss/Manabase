import React, { useState } from "react";
import { Link } from "react-router-dom";
import EdgeCard from "../components/EdgeCard";

const CARDS = [
  { name: "Breeding Pool", image: "https://cards.scryfall.io/normal/front/b/b/bb54233c-0844-4965-9cde-e8a4ef3e11b8.jpg" },
  { name: "Command Tower", image: "https://cards.scryfall.io/normal/front/8/6/86424491-a372-40c4-bfb5-faa2b2d41d4c.jpg" },
  { name: "Ancient Tomb", image: "https://cards.scryfall.io/normal/front/b/d/bd3d4b4b-cf31-4f89-8140-9650edb03c7b.jpg" },
  { name: "Zagoth Triome", image: "https://cards.scryfall.io/normal/front/c/c/cc520518-2063-4b57-a0d4-10cf62a7175e.jpg" },
];

const STATES = [
  { card: CARDS[0], kind: "real", title: "Real", text: "You own it. No edge, just the card." },
  { card: CARDS[0], kind: "copy", title: "Copy", text: "A proxy. The blue edge marks it, and it stays beside the real card it came from." },
  { card: CARDS[2], kind: "real", holder: "A friend has it", title: "Real, elsewhere", text: "Someone you trade with owns it. Ask them for it." },
  { card: CARDS[3], kind: "missing", title: "Nothing to copy yet", text: "It is on your list, and nobody you trade with has one." },
];

const STALLS = [
  { color: "#e36d36", title: "Build", text: "Pick your colors and get a land base that fits your Commander deck.", to: "/builder", link: "Build a land base" },
  { color: "#1c7f86", title: "Collection", text: "Keep track of every card you own, real or proxy.", to: "/collection", link: "Open collection" },
  { color: "#7a3350", title: "Decks", text: "Sync your Archidekt and Moxfield decks and keep your proxy list up to date.", to: "/decks", link: "Sync a deck" },
  { color: "#5d6b2f", title: "Trade", text: "See where your wishlist and a friend’s collection overlap.", to: "/trade", link: "Find a trade" },
];

const joinNames = (names) =>
  names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

function CopyStage({ x }) {
  const cards = CARDS.slice(0, x);
  return (
    <section className={`dg-stage x${x}`} aria-label="Real cards and their copies">
      <div className="dg-stage-side">
        <span className="dg-stage-label">Real</span>
        {cards.map((card) => <EdgeCard key={card.name} {...card} />)}
      </div>
      <div className="dg-stage-side copies">
        <span className="dg-stage-label">Copies</span>
        {cards.map((card) => (
          <div className="dg-copy-row" key={card.name}>
            {Array.from({ length: x }, (_, i) => <EdgeCard key={i} {...card} kind="copy" />)}
          </div>
        ))}
      </div>
    </section>
  );
}

function Awning({ color }) {
  return (
    <svg viewBox="0 0 240 64" preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M${i * 40} 0h40v44a20 18 0 0 1-40 0z`} fill={i % 2 ? "#f7f4f6" : color} />
      ))}
      <rect width="240" height="7" fill="#1f141b" />
    </svg>
  );
}

export default function Landing() {
  const [x, setX] = useState(3);

  return (
    <div className="dg dg-landing">
      <div className="dg-hero-ground">
        <div className="dg-hero">
          <section className="dg-hero-text">
            <h1>Every good copy starts with a real one</h1>
            <p>Track the cards you own, then print proxies of them for every deck that wants one. Manabase remembers which is which.</p>
            <div>
              <div className="dg-x-label" id="choose-x">Choose X</div>
              <div className="dg-x" role="group" aria-labelledby="choose-x">
                {[1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={n === x} onClick={() => setX(n)}>{n}</button>
                ))}
              </div>
              <p className="dg-x-result" aria-live="polite">
                <strong>{x === 1 ? "1 real card, 1 copy." : `${x} real cards, ${x} copies of each, ${x * x} proxies.`}</strong>{" "}
                Doppelgang at X = {x} costs {3 * x + 2} mana. Here it copies {joinNames(CARDS.slice(0, x).map((c) => c.name))}.
              </p>
            </div>
            <div className="dg-hero-links">
              <Link className="dg-btn solid" to="/collection">Add your real cards</Link>
              <Link to="/builder">Build a land base</Link>
            </div>
          </section>
          <CopyStage x={x} />
        </div>
      </div>

      <section className="dg-wrap">
        <h2>Tell them apart by the edge</h2>
        <p className="dg-intro">On your proxy list, a card and its copies share the same art. Only the edge changes.</p>
        <div className="dg-states">
          {STATES.map((s) => (
            <div className="dg-state" key={s.title}>
              <div className="dg-state-card">
                <EdgeCard {...s.card} kind={s.kind} />
                {s.holder && <span className="dg-holder">{s.holder}</span>}
              </div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="dg-market">
        <div className="dg-wrap">
          <h2>Four stalls, one market</h2>
          <div className="dg-stalls">
            {STALLS.map((s) => (
              <div className="dg-stall" key={s.title}>
                <Awning color={s.color} />
                <div className="dg-stall-body">
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                  <Link to={s.to}>{s.link}</Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="dg-footer">
        <div className="dg-wrap">
          <nav aria-label="Footer">
            <Link to="/faq">FAQ</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
            <Link to="/cookie-policy">Cookie Policy</Link>
            <Link to="/refund-policy">Refund Policy</Link>
            <a href="/sitemap.xml" target="_blank" rel="noreferrer">Sitemap</a>
          </nav>
          <div className="dg-footer-legal">
            <p><strong>Manabase Open Source Project</strong> &bull; Contact: <a href="mailto:support@manabase.com">support@manabase.com</a> &bull; Jurisdiction: Delaware, USA</p>
            <p>&copy; {new Date().getFullYear()} Manabase. Magic: The Gathering is a trademark of Wizards of the Coast LLC, a subsidiary of Hasbro, Inc.</p>
            <p>Manabase is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
