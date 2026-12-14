import React, { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/solid";

export default function LandCycleSelector({ groupedLandcycles, selected, toggle, moveDown }) {
    const [open, setOpen] = useState(true); // dropdown open by default

    const tiers = [
        ["top", "Top Tier (Always Enter Untapped)"],
        ["mid", "Mid Tier (Sometimes Enter Untapped)"],
        ["bottom", "Bottom Tier (Always Enter Tapped)"],
    ];

    return (
        <div className="section land-cycle-section">
            <h3 className="dropdown-header">
                <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                    <span>Land Cycles</span>
                    <ChevronDownIcon aria-hidden="true" />
                </button>
            </h3>

            {open && (
                <>
                    {tiers.map(([tier, label]) => (
                        <div key={tier} className={`tier-group ${tier}`}>
                            <div className="tier-label">{label}</div>
                            <div className="taglist">
                                {(groupedLandcycles[tier] || []).map((lc) => (
                                    <button
                                        key={lc.id ?? lc.name}
                                        aria-pressed={selected.landcycles.has(lc.id ?? lc.name)}
                                        onClick={() =>
                                            toggle("landcycles", lc.id ?? lc.name)
                                        }
                                        className={[
                                            "tag",
                                            lc.fetchable ? "fetchable" : "",
                                            selected.landcycles.has(lc.id ?? lc.name)
                                                ? "active"
                                                : "",
                                        ].join(" ")}
                                        title={
                                            (lc.fetchable ? "Fetchable. " : "") +
                                            (lc.description || "")
                                        }
                                    >
                                        {lc.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </>
            )}
        </div>
    );
}
