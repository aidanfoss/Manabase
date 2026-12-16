import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon, XCircleIcon, InformationCircleIcon, XMarkIcon } from "@heroicons/react/24/solid";

const TOAST_ICONS = {
  success: CheckCircleIcon,
  error: XCircleIcon,
  warning: ExclamationTriangleIcon,
  info: InformationCircleIcon,
};

/**
 * Guess a toast type for legacy window.alert() calls. Errors are checked first
 * so a message like "Failed to save" is never shown as a success.
 */
export function classifyAlertMessage(msg) {
  const s = String(msg).toLowerCase();
  if (/\b(fail(ed|ure)?|error|invalid|could not|couldn't|unable|denied|not found)\b/.test(s)) return "error";
  if (/\b(please|warning|must|required)\b/.test(s)) return "warning";
  if (/\b(success(fully)?|saved|copied|joined|added|removed|updated|deleted|sent|imported|created)\b/.test(s)) return "success";
  return "info";
}

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = "info", duration = 3500) => {
    const id = Date.now() + Math.random().toString(36).substr(2, 9);
    setToasts((prev) => [...prev, { id, message, type }]);

    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, [removeToast]);

  // Override window.alert globally so native browser alert prompts are never shown
  useEffect(() => {
    const originalAlert = window.alert;
    window.alert = (msg) => {
      if (!msg) return;
      const strMsg = String(msg);
      const type = classifyAlertMessage(strMsg);
      // Errors stay up longer so they can be read.
      showToast(strMsg, type, type === "error" ? 6000 : 3500);
    };

    return () => {
      window.alert = originalAlert;
    };
  }, [showToast]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="top-toast-container" aria-live="polite">
        {toasts.map((t) => {
          const Icon = TOAST_ICONS[t.type] || InformationCircleIcon;
          return (
            <div
              key={t.id}
              className={`top-toast-banner ${t.type}`}
              role={t.type === "error" ? "alert" : "status"}
              onClick={() => removeToast(t.id)}
            >
              <Icon className="toast-icon" aria-hidden="true" />
              <div className="toast-message">{t.message}</div>
              <button
                type="button"
                className="toast-close"
                aria-label="Dismiss notification"
                onClick={(e) => { e.stopPropagation(); removeToast(t.id); }}
              >
                <XMarkIcon aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: (msg, type) => {
        window.alert(msg);
      }
    };
  }
  return ctx;
}
