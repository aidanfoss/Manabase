import { useEffect, useState } from "react";
import { api } from "../api/client";

// Where each listed card comes from, by card name. Null until loaded or when the
// request fails. Loads again whenever `lists` changes, so pass state, not new arrays.
export function useCardOrigins(lists) {
  const [origins, setOrigins] = useState(null);

  useEffect(() => {
    if (!localStorage.getItem("token")) return undefined;
    let current = true;
    api.getCardOrigins()
      .then((data) => current && setOrigins(data))
      .catch((e) => {
        console.error("Failed to trace cards:", e);
        if (current) setOrigins(null);
      });
    return () => { current = false; };
  }, [lists]);

  return origins;
}
