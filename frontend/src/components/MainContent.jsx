import React from "react";
import Card from "./Card";
import { toFrontFaceName } from "../utils/cardHelpers";

// What to do next when no cards are showing
function emptyPrompt(selected) {
    const hasColors = selected.colors.size > 0;
    const hasLands = selected.landcycles.size > 0 || selected.packages.size > 0;
    if (hasColors && hasLands) {
        return ["No cards match", "Nothing you picked fits these colors. Try another land cycle or add a color."];
    }
    if (hasLands) {
        return ["Now pick your colors", "Without a color, only colorless cards show up here."];
    }
    if (hasColors) {
        return ["Now pick a land cycle", "Your colors are set. Choose a land cycle or a preset to see its cards."];
    }
    return ["Start with your colors", "Pick your deck's colors, then the land cycles you want, such as Fetchland or Painland. The matching cards show up here with their prices."];
}

export default function MainContent({ data, status, error, userCollection = [], selected, onOpenSidebar }) {
    function exportSection(name, cards) {
        if (!cards?.length) return;
        const lines = cards.map((c) => {
            const setCode = (c.set || c.prints?.[0]?.set || "").toUpperCase();
            const collector = c.collector_number || c.prints?.[0]?.collector_number || "";
            if (setCode && collector) return `1 ${toFrontFaceName(c.name)} (${setCode}) ${collector}`;
            if (setCode) return `1 ${toFrontFaceName(c.name)} (${setCode})`;
            return `1 ${toFrontFaceName(c.name)}`;
        });
        const blob = new Blob([lines.join("\n")], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${name}.txt`;
        link.click();
        URL.revokeObjectURL(url);
    }

    function copySection(name, cards) {
        if (!cards?.length) return;
        const text = cards
            .map((c) => {
                const setCode = (c.set || c.prints?.[0]?.set || "").toUpperCase();
                const collector = c.collector_number || c.prints?.[0]?.collector_number || "";
                if (setCode && collector) return `1 ${toFrontFaceName(c.name)} (${setCode}) ${collector}`;
                if (setCode) return `1 ${toFrontFaceName(c.name)} (${setCode})`;
                return `1 ${toFrontFaceName(c.name)}`;
            })
            .join("\n");
        navigator.clipboard.writeText(text);
        alert(`Copied ${name} list to clipboard!`);
    }

    const ready = status !== "loading" && status !== "error";
    const hasCards = ready && Boolean(data.lands?.length || data.nonlands?.length);
    const [emptyTitle, emptyText] = emptyPrompt(selected);

    return (
        <main className="main">
            <header className="dg proxy-hero">
                <div className="proxy-hero-inner">
                    <div>
                        <h1>Build a land base</h1>
                        <p>Pick your colors and land cycles, then copy or export the list.</p>
                    </div>
                    {hasCards && (
                        <button type="button" className="dg-btn solid" onClick={onOpenSidebar}>
                            Change colors and lands
                        </button>
                    )}
                </div>
            </header>

            <div className="builder-body">
                {status === "loading" && <div className="status">Loading cards…</div>}
                {status === "error" && <div className="status error">Error: {error}</div>}

                {ready && !hasCards && (
                    <div className="dg builder-empty">
                        <h2>{emptyTitle}</h2>
                        <p>{emptyText}</p>
                        <button type="button" className="dg-btn" onClick={onOpenSidebar}>
                            Choose colors and lands
                        </button>
                    </div>
                )}

                {ready && ["lands", "nonlands"].map((section) => {
                    const cards = data[section] || [];
                    if (!cards.length) return null;
                    const title = section === "lands" ? "Lands" : "Non-Lands";
                    return (
                        <div key={section}>
                            <div className="section-title-row">
                                <h2 className="section-title">{title}</h2>
                                {cards.length > 0 && (
                                    <div className="export-controls">
                                        <button
                                            className="export-btn"
                                            onClick={() => exportSection(title, cards)}
                                        >
                                            Export
                                        </button>
                                        <button
                                            className="copy-btn small"
                                            onClick={() => copySection(title, cards)}
                                        >
                                            Copy
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div className="grid">
                                {cards.map((it, i) => (
                                    <Card key={i} item={it} userCollection={userCollection} />
                                ))}
                            </div>
                        </div>
                    );
                })}
            </div>
        </main>
    );
}
