import React, { useState, useMemo, useEffect, useCallback } from "react";
import { ChevronDownIcon, Cog6ToothIcon, XMarkIcon } from "@heroicons/react/24/solid";



import { api } from "../api/client";

const LandPresetSelector = ({ selectedPackages, selectedColors, selectedLandcycles, onPresetSelect, onManagePresets }) => {
  const [presets, setPresets] = useState([]);
  const [selectedPreset, setSelectedPreset] = useState(null);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  // Debounced function to load presets with retry logic
  const loadPresetsWithRetry = useCallback(async (packagesParam, landcyclesParam, colorsParam, attempt = 0) => {
    try {
      // The API sends prices as "$12.34"
      const loadedPresets = (await api.getLandcyclePresets(packagesParam, landcyclesParam, colorsParam)).map(preset => ({
        ...preset,
        price: Number(String(preset.price ?? 0).replace(/[^0-9.]/g, "")) || 0
      }));

      // Check if all presets have valid pricing (not $0)
      const hasValidPricing = loadedPresets.every(preset =>
        preset.price !== undefined && preset.price !== null && preset.price > 0
      );

      if (!hasValidPricing && attempt < 3) {
        // Wait before retrying (exponential backoff)
        const delay = Math.pow(2, attempt) * 1000; // 1s, 2s, 4s
        setTimeout(() => {
          loadPresetsWithRetry(packagesParam, landcyclesParam, colorsParam, attempt + 1);
        }, delay);
        return;
      }

      setPresets(loadedPresets);
      setLoaded(true);
    } catch (error) {
      console.error('Error loading presets:', error);
      if (attempt < 3) {
        // Retry on error with backoff
        const delay = Math.pow(2, attempt) * 1000;
        setTimeout(() => {
          loadPresetsWithRetry(packagesParam, landcyclesParam, colorsParam, attempt + 1);
        }, delay);
      }
    }
  }, []);

  // Load presets from backend with current selection (debounced)
  useEffect(() => {
    const packagesParam = [...selectedPackages].join(',');
    const landcyclesParam = [...selectedLandcycles].join(',');
    const colorsParam = [...selectedColors].join(',');

    // Debounce the API call
    const debounceTimer = setTimeout(() => {
      loadPresetsWithRetry(packagesParam, landcyclesParam, colorsParam);
      setRetryCount(0);
    }, 500);

    return () => clearTimeout(debounceTimer);
  }, [selectedPackages, selectedColors, selectedLandcycles, loadPresetsWithRetry]);

  const handlePresetSelect = (preset) => {
    setSelectedPreset(preset);
    onPresetSelect(preset);
  };

  const handleDeletePreset = (presetId) => {
    if (!window.confirm('Delete this preset?')) return;

    api.deletePreset(presetId)
      .then(() => {
        // Remove from local state and reload
        setPresets(prev => prev.filter(p => p.id !== presetId));
      })
      .catch(console.error);
  };

  return (
    <div className="section">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
        <h3 className="dropdown-header" style={{ margin: 0 }}>
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span>Presets</span>
            <ChevronDownIcon aria-hidden="true" />
          </button>
        </h3>
        {onManagePresets && (
          <button 
            className="manage-presets-btn"
            onClick={onManagePresets}
            title="Manage Presets"
          >
            <Cog6ToothIcon aria-hidden="true" /> Manage
          </button>
        )}
      </div>

      {open && (
        <>
          {presets.length === 0 ? (
            <p className="no-presets">{loaded ? "No presets yet." : "Loading presets..."}</p>
          ) : (
            <div className="preset-list">
              {presets.map((preset) => (
                <div
                  key={preset.id || preset.name}
                  className={`preset-card ${selectedPreset?.name === preset.name ? 'selected' : ''} ${preset.isUserPreset ? 'user-preset' : preset.isDefaultPreset ? 'default-preset' : ''}`}
                  onClick={() => handlePresetSelect(preset)}
                >
                  <div className="preset-header">
                    <h4>{preset.name}</h4>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span className={`price ${preset.price > 50 ? 'high-price' : 'low-price'}`}>${preset.price.toFixed(2)}</span>
                      {preset.isUserPreset && !preset.isDefaultPreset && (
                        <button
                          className="delete-preset-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeletePreset(preset.id);
                          }}
                          title="Delete preset"
                          aria-label="Delete preset"
                        >
                          <XMarkIcon style={{ width: "18px", height: "18px" }} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="preset-description">{preset.description}</p>
                  <div className="preset-lands">
                    {Object.keys(preset.landCycles).map((landCycle) => (
                      <div key={landCycle} className="land-item">
                        <span className="land-type">{landCycle.replace(/land$/i, ' land')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default LandPresetSelector;
