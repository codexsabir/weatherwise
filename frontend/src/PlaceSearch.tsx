import { useId, useRef, useState } from "react";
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
  const id = useId(),
    [query, setQuery] = useState(value?.label || ""),
    [results, setResults] = useState<Place[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [previous, setPrevious] = useState(value);
  const request = useRef(0);
  // Keep externally swapped/preset locations and the displayed input in sync.
  if (previous !== value) {
    setPrevious(value);
    if (value) setQuery(value.label);
  }
  async function search() {
    if (query.trim().length < 2) {
      setError("Enter at least two characters.");
      return;
    }
    const token = ++request.current;
    setBusy(true);
    setError("");
    setResults(null);
    try {
      const response = await fetch(
        `/api/places?q=${encodeURIComponent(query.trim())}`,
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Search is unavailable.");
      if (token === request.current) {
        setResults(data.places);
        if (!data.places.length)
          setError("No cities found. Try a nearby town or another spelling.");
      }
    } catch (e) {
      if (token === request.current)
        setError(e instanceof Error ? e.message : "Search is unavailable.");
    } finally {
      if (token === request.current) setBusy(false);
    }
  }
  return (
    <div className="place-field">
      <label htmlFor={id}>{label}</label>
      <div className={`place-input ${value ? "has-value" : ""}`}>
        <MapPin size={17} />
        <input
          id={id}
          value={query}
          disabled={disabled}
          autoComplete="off"
          placeholder="Search a city or town"
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            ++request.current;
            setBusy(false);
            setQuery(e.target.value);
            onChange(null);
            setResults(null);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
            if (e.key === "Escape") setResults(null);
          }}
        />
        <button
          type="button"
          className="icon-button search-place"
          onClick={() => void search()}
          disabled={busy || disabled}
          aria-label={`Search ${label.toLowerCase()}`}
        >
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : value ? (
            <Check size={17} />
          ) : (
            <Search size={17} />
          )}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
      {results && results.length > 0 && (
        <div className="place-results" aria-label={`${label} search results`}>
          <div className="results-heading">
            Choose a location
            <button type="button" onClick={() => setResults(null)}>
              Close
            </button>
          </div>
          {results.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onChange(p);
                setQuery(p.label);
                setResults(null);
              }}
            >
              <MapPin size={15} />
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
