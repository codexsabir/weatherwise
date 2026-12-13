import { useEffect, useId, useRef, useState } from "react";
import { Search, MapPin, LoaderCircle, Check } from "lucide-react";
import type { Place } from "./types";

export default function PlaceSearch({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
  disabled: boolean;
}) {
  const id = useId();
  const listId = `${id}-suggestions`;
  const [query, setQuery] = useState(value?.label || "");
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [previous, setPrevious] = useState(value);
  const pending = useRef<AbortController | null>(null);
  const lastLookup = useRef<{ query: string; places: Place[] } | null>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);

  // Swaps and preset journeys supply selected places from the parent. Clearing
  // a selection while typing must preserve the user's unfinished query.
  if (previous !== value) {
    setPrevious(value);
    if (value) {
      setQuery(value.label);
      setResults(null);
      setActiveIndex(-1);
      setError("");
    }
  }

  const searchText = query.trim();
  const showPanel =
    focused &&
    !dismissed &&
    !disabled &&
    !value &&
    searchText.length >= 2 &&
    results !== null;
  const open = showPanel && results.length > 0;

  useEffect(() => {
    setBusy(false);
    if (disabled || !focused || dismissed || value || searchText.length < 2)
      return;

    // Reopening the same suggestions should not issue another network request.
    if (lastLookup.current?.query === searchText) {
      setResults(lastLookup.current.places);
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const response = await fetch(
          `/api/places?q=${encodeURIComponent(searchText)}`,
          { signal: controller.signal },
        );
        const data = await response.json().catch(() => {
          throw Error(
            "Location suggestions are unavailable. Please try again.",
          );
        });
        if (!response.ok)
          throw Error(data.error || "Location suggestions are unavailable.");
        if (!Array.isArray(data.places))
          throw Error(
            "Location suggestions are unavailable. Please try again.",
          );
        if (!controller.signal.aborted) {
          lastLookup.current = { query: searchText, places: data.places };
          setResults(data.places);
          setActiveIndex(-1);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setResults(null);
          setError(
            e instanceof Error
              ? e.message
              : "Location suggestions are unavailable.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
      if (pending.current === controller) pending.current = null;
    };
  }, [query, searchText, focused, dismissed, disabled, value]);

  useEffect(() => {
    if (open && activeIndex >= 0) {
      options.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, open]);

  function choose(place: Place) {
    pending.current?.abort();
    setBusy(false);
    setQuery(place.label);
    setResults(null);
    setActiveIndex(-1);
    setDismissed(true);
    setError("");
    onChange(place);
  }

  return (
    <div className="place-field">
      <label htmlFor={id}>{label}</label>
      <div className={`place-input ${value ? "has-value" : ""}`}>
        <MapPin size={17} aria-hidden="true" />
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={
            open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined
          }
          value={query}
          disabled={disabled}
          autoComplete="off"
          placeholder="Start typing a city or town"
          aria-describedby={error ? `${id}-error` : undefined}
          onFocus={() => {
            setFocused(true);
            setDismissed(false);
            setError("");
          }}
          onBlur={() => {
            pending.current?.abort();
            setFocused(false);
            setBusy(false);
            setActiveIndex(-1);
          }}
          onChange={(e) => {
            pending.current?.abort();
            setBusy(false);
            setQuery(e.target.value);
            setResults(null);
            setActiveIndex(-1);
            setDismissed(false);
            setError("");
            onChange(null);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (!value && searchText.length >= 2) {
                e.preventDefault();
                setDismissed(false);
                if (results?.length) {
                  const count = results.length;
                  setActiveIndex((index) =>
                    e.key === "ArrowDown"
                      ? (index + 1) % count
                      : index < 0
                        ? count - 1
                        : (index - 1 + count) % count,
                  );
                }
              }
            } else if (e.key === "Enter" && !value) {
              e.preventDefault();
              if (open) choose(results[activeIndex < 0 ? 0 : activeIndex]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              pending.current?.abort();
              setBusy(false);
              setDismissed(true);
              setActiveIndex(-1);
            }
          }}
        />
        <span className="search-place" aria-hidden="true">
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : value ? (
            <Check size={17} />
          ) : (
            <Search size={17} />
          )}
        </span>
      </div>
      <span className="sr-only" role="status">
        {busy
          ? "Finding location suggestions."
          : showPanel
            ? results.length
              ? `${results.length} suggestions available. Use the arrow keys to browse and Enter to select.`
              : "No matching cities found."
            : ""}
      </span>
      {error && focused && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
      {showPanel && (
        <div className="place-results">
          <div className="results-heading">Choose a location</div>
          {results.length ? (
            <div id={listId} role="listbox" aria-label={`${label} suggestions`}>
              {results.map((place, index) => (
                <button
                  key={place.id || place.label}
                  id={`${id}-option-${index}`}
                  ref={(element) => {
                    options.current[index] = element;
                  }}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(place)}
                >
                  <MapPin size={15} aria-hidden="true" />
                  <span>{place.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="place-empty">
              No matching cities. Try a nearby town or another spelling.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
