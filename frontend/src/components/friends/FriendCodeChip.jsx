import React, { useEffect, useState } from "react";
import { ClipboardDocumentIcon, CheckIcon } from "@heroicons/react/24/solid";
import { api } from "../../api/client";
import { useToast } from "../../context/ToastContext";

// Fetched once per signed-in session (keyed by token, so switching user refetches).
const cache = { token: null, code: null };

export function useFriendCode(enabled = true) {
  const token = typeof localStorage !== "undefined" ? localStorage.getItem("token") : null;
  const [code, setCode] = useState(cache.token === token ? cache.code : null);
  useEffect(() => {
    if (!enabled || !token) return undefined;
    if (cache.token === token && cache.code) {
      setCode(cache.code);
      return undefined;
    }
    let cancelled = false;
    api.getFriendCode()
      .then((data) => {
        cache.token = token;
        cache.code = data?.friend_code || null;
        if (!cancelled) setCode(cache.code);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [enabled, token]);
  return code;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Shows the signed-in user's friend code with a copy button. */
export default function FriendCodeChip({ compact = false, enabled = true }) {
  const code = useFriendCode(enabled);
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!code) return;
    if (await copyText(code)) {
      setCopied(true);
      showToast(`Friend code ${code} copied`, "success");
      setTimeout(() => setCopied(false), 1500);
    } else {
      showToast("Could not copy. Select the code and copy it by hand.", "error");
    }
  };

  return (
    <div className={`friend-code-chip${compact ? " compact" : ""}`} data-keep-open>
      <span className="friend-code-label">Your friend code</span>
      <span className="friend-code-value">
        <code>{code || "········"}</code>
        <button
          type="button"
          className="friend-code-copy"
          onClick={handleCopy}
          disabled={!code}
          aria-label={copied ? "Friend code copied" : "Copy friend code"}
          title="Copy friend code"
        >
          {copied ? <CheckIcon aria-hidden="true" /> : <ClipboardDocumentIcon aria-hidden="true" />}
        </button>
      </span>
    </div>
  );
}
