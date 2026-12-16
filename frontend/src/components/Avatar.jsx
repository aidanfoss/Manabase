import React from "react";

const PALETTE = ["#e36d36", "#45c1ff", "#f3b23e", "#8fd3a5", "#c792ea", "#f0968a"];

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * User avatar. Uses the uploaded image when there is one; otherwise renders
 * initials locally so no identifier (username or email) is sent to a third party.
 */
export default function Avatar({ src, name, size = 32, className = "" }) {
  const label = name || "?";
  if (src) {
    return <img src={src} alt="" className={`avatar ${className}`} style={{ width: size, height: size }} />;
  }
  const initials = label.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "?";
  const bg = PALETTE[hashString(label) % PALETTE.length];
  return (
    <span
      className={`avatar avatar-initials ${className}`}
      aria-hidden="true"
      style={{ width: size, height: size, background: bg, fontSize: Math.round(size * 0.4) }}
    >
      {initials}
    </span>
  );
}
