// @vitest-environment jsdom
import { useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlaceSearch from "./PlaceSearch";
import type { Place } from "./types";

const chicago: Place = {
  id: "1",
  name: "Chicago",
  label: "Chicago, Illinois, United States",
  coordinate: [-87.63, 41.88],
};
const mexico: Place = {
  id: "2",
  name: "Chicago",
  label: "Chicago, Jalisco, Mexico",
  coordinate: [-104.16, 22.34],
};
const dallas: Place = {
  id: "3",
  name: "Dallas",
  label: "Dallas, Texas, United States",
  coordinate: [-96.8, 32.78],
};
const fetchMock = vi.fn();
const response = (places: Place[]) =>
  ({ ok: true, json: async () => ({ places }) }) as Response;
const advance = async (ms = 300) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

function Field({
  initial = null,
  disabled = false,
  selected = () => {},
}: {
  initial?: Place | null;
  disabled?: boolean;
  selected?: (place: Place | null) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <PlaceSearch
      label="From"
      value={value}
      disabled={disabled}
      onChange={(place) => {
        setValue(place);
        selected(place);
      }}
    />
  );
}

function type(query: string) {
  const input = screen.getByRole("combobox", { name: "From" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: query } });
  return input as HTMLInputElement;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset().mockResolvedValue(response([chicago, mexico]));
  vi.stubGlobal("fetch", fetchMock);
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("location suggestions", () => {
  it("suggests automatically after a short pause, without a search button", async () => {
    render(<Field />);
    type("C");
    await advance(500);
    expect(fetchMock).not.toHaveBeenCalled();
    type("Ch");
    await advance(200);
    type("Chi");
    await advance(299);
    expect(fetchMock).not.toHaveBeenCalled();
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/places?q=Chi");
    expect(screen.getAllByRole("option")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /search/i })).toBeNull();
  });

  it("supports arrow navigation and Enter selection while keeping the selected label", async () => {
    const selected = vi.fn();
    render(<Field selected={selected} />);
    const input = type("Chi");
    await advance();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toBe(
      screen.getAllByRole("option")[0].id,
    );
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe(
      "true",
    );
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false);
    expect(selected).toHaveBeenLastCalledWith(chicago);
    expect(input.value).toBe(chicago.label);
    expect(screen.queryByRole("listbox")).toBeNull();
    await advance(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("allows clicking a suggestion without losing it to input blur", async () => {
    const selected = vi.fn();
    render(<Field selected={selected} />);
    const input = type("Chi");
    await advance();
    const option = screen.getByRole("option", { name: mexico.label });
    expect(fireEvent.mouseDown(option)).toBe(false);
    fireEvent.click(option);
    expect(selected).toHaveBeenLastCalledWith(mexico);
    expect(input.value).toBe(mexico.label);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("ignores late results from an aborted, older query", async () => {
    let finishOld!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishOld = resolve;
        }),
    );
    fetchMock.mockResolvedValueOnce(response([dallas]));
    render(<Field />);
    type("Chi");
    await advance();
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    type("Dal");
    expect(signal.aborted).toBe(true);
    await advance();
    expect(screen.getByRole("option", { name: dallas.label })).toBeTruthy();
    await act(async () => {
      finishOld(response([chicago]));
    });
    expect(screen.queryByRole("option", { name: chicago.label })).toBeNull();
    expect(screen.getByRole("option", { name: dallas.label })).toBeTruthy();
  });

  it("closes with Escape and reopens with arrows without another lookup", async () => {
    render(<Field />);
    const input = type("Chi");
    await advance();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listbox")).toBeNull();
    await advance(500);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending lookup on Escape and starts again on Arrow Down", async () => {
    render(<Field />);
    const input = type("Chi");
    await advance(100);
    fireEvent.keyDown(input, { key: "Escape" });
    await advance(500);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await advance();
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("cancels lookups when focus leaves or the field is disabled", async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const { rerender } = render(<Field />);
    const input = type("Chi");
    await advance();
    const firstSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    fireEvent.blur(input);
    expect(firstSignal.aborted).toBe(true);
    fireEvent.focus(input);
    await advance();
    const secondSignal = fetchMock.mock.calls[1][1].signal as AbortSignal;
    rerender(<Field disabled />);
    expect(secondSignal.aborted).toBe(true);
    expect(input.disabled).toBe(true);
  });

  it("shows empty and failed lookups clearly and recovers on the next query", async () => {
    fetchMock.mockResolvedValueOnce(response([]));
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: "Please wait one minute." }),
    });
    fetchMock.mockResolvedValueOnce(response([dallas]));
    render(<Field />);
    type("Xyz");
    await advance();
    expect(screen.getByText(/No matching cities\. Try/)).toBeTruthy();
    type("Chi");
    await advance();
    expect(screen.getByRole("alert").textContent).toBe(
      "Please wait one minute.",
    );
    type("Dal");
    await advance();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("option", { name: dallas.label })).toBeTruthy();
  });

  it("keeps a newly supplied preset even if an old lookup later resolves", async () => {
    let finishOld!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finishOld = resolve;
        }),
    );
    const { rerender } = render(
      <PlaceSearch
        label="From"
        value={null}
        disabled={false}
        onChange={vi.fn()}
      />,
    );
    const input = type("Chi");
    await advance();
    rerender(
      <PlaceSearch
        label="From"
        value={dallas}
        disabled={false}
        onChange={vi.fn()}
      />,
    );
    await act(async () => {
      finishOld(response([chicago]));
    });
    expect(input.value).toBe(dallas.label);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("does not get stuck when a trailing space is typed during a lookup", async () => {
    fetchMock.mockImplementationOnce(() => new Promise(() => {}));
    fetchMock.mockResolvedValueOnce(response([chicago]));
    render(<Field />);
    type("Chi");
    await advance();
    type("Chi ");
    await advance();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("option", { name: chicago.label })).toBeTruthy();
  });
});
