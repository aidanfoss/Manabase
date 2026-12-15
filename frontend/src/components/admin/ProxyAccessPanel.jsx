import React, { useEffect, useState } from "react";
import { EyeIcon } from "@heroicons/react/24/solid";
import { api } from "../../api/client";
import { useToast } from "../../context/ToastContext";
import "./proxyAccess.css";

const accessLabel = ({ forced, allowed }) => {
  if (forced) return "Forced on by admin";
  return allowed ? "Allowed by owner" : "Off";
};

/** Lets an admin share one friend's proxy list with another, whatever the owner chose. */
export default function ProxyAccessPanel() {
  const { showToast } = useToast();
  const [search, setSearch] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(null);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      api.getProxyAccess(search.trim())
        .then((data) => {
          if (!current) return;
          setResult(data);
          setError(null);
        })
        .catch((err) => {
          console.error("Failed to load proxy access:", err);
          if (current) setError("Could not load proxy access. Reload the page to try again.");
        });
    }, search ? 250 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);

  const toggle = async (row) => {
    const forced = !row.forced;
    setSaving(row.id);
    try {
      await api.setProxyAccess(row.owner_id, row.viewer_id, forced);
      setResult((prev) => ({ ...prev, rows: prev.rows.map((r) => (r.id === row.id ? { ...r, forced } : r)) }));
      showToast(
        forced
          ? `${row.viewer_name} can now see and order ${row.owner_name}'s proxies.`
          : `${row.owner_name} decides again whether ${row.viewer_name} sees their proxies.`,
        "success"
      );
    } catch (err) {
      console.error("Failed to change proxy access:", err);
      showToast("Could not change proxy access. Try again.", "error");
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="proxy-access" aria-labelledby="proxy-access-title">
      <h2 id="proxy-access-title"><EyeIcon aria-hidden="true" /> Proxy access</h2>
      <p>
        Force a friend's proxy list to be shared, even if the owner has it turned off. The viewer can see the list and
        add it to their orders. The owner is told an admin turned it on and cannot turn it off.
      </p>
      <input
        type="search"
        aria-label="Find a user"
        placeholder="Find a user by name or email"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {!error && !result && <p>Loading proxy access...</p>}
      {!error && result?.rows.length === 0 && <p>{search.trim() ? "No friendships match." : "No one has added a friend yet."}</p>}
      {!error && result?.rows.length > 0 && (
        <>
          <div className="proxy-access-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Proxy list of</th>
                  <th scope="col">Seen by</th>
                  <th scope="col">Access</th>
                  <th scope="col"><span className="proxy-access-hidden">Change access</span></th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.owner_name}<small>{row.owner_email}</small></td>
                    <td>{row.viewer_name}<small>{row.viewer_email}</small></td>
                    <td className={row.forced ? "forced" : row.allowed ? "allowed" : undefined}>{accessLabel(row)}</td>
                    <td>
                      <button
                        type="button"
                        disabled={saving !== null}
                        aria-label={`${row.forced ? "Stop forcing" : "Force on"}: ${row.viewer_name} sees ${row.owner_name}'s proxies`}
                        onClick={() => toggle(row)}
                      >
                        {row.forced ? "Stop forcing" : "Force on"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.total > result.rows.length && (
            <p>Showing {result.rows.length} of {result.total}. Search to narrow it down.</p>
          )}
        </>
      )}
    </section>
  );
}
