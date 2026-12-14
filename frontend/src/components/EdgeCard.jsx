import React, { useState } from "react";
import "../styles/doppelgang.css";

const LABELS = {
  real: "real card",
  copy: "proxy copy",
  missing: "no real copy yet",
};

// A card whose edge says what it is: "real" (solid), "copy" (blue edge) or
// "missing" (dashed outline, nothing to copy yet).
export default function EdgeCard({ name, image, kind = "real", decorative = false }) {
  const [failedImage, setFailedImage] = useState(null);
  const showImage = image && failedImage !== image;

  return (
    <span className={`dg-card ${kind}`} aria-hidden={decorative || undefined}>
      {showImage ? (
        <img
          src={image}
          alt={decorative ? "" : `${name}, ${LABELS[kind]}`}
          loading="lazy"
          onError={() => setFailedImage(image)}
        />
      ) : (
        <span className="dg-card-name">{name}</span>
      )}
    </span>
  );
}
